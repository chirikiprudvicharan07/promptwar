import fs from "node:fs";
import path from "node:path";
import net from "node:net";
import { afterAll, beforeAll, describe, it } from "vitest";
import {
  assertFails,
  assertSucceeds,
  initializeTestEnvironment,
  type RulesTestEnvironment,
} from "@firebase/rules-unit-testing";
import { doc, getDoc, setDoc, updateDoc } from "firebase/firestore";
import { ref, uploadBytes, getBytes } from "firebase/storage";

async function isPortOpen(host: string, port: number): Promise<boolean> {
  return new Promise((resolve) => {
    const socket = new net.Socket();
    socket.setTimeout(500);
    socket.on("connect", () => {
      socket.destroy();
      resolve(true);
    });
    socket.on("error", () => resolve(false));
    socket.on("timeout", () => {
      socket.destroy();
      resolve(false);
    });
    socket.connect(port, host);
  });
}

const emulatorRunning = await isPortOpen("127.0.0.1", 8080);

describe.skipIf(!emulatorRunning)("Firebase Firestore & Storage security rules", () => {
  let testEnv: RulesTestEnvironment;

  beforeAll(async () => {
    const firestoreRules = fs.readFileSync(path.resolve(process.cwd(), "firestore.rules"), "utf8");
    const storageRules = fs.readFileSync(path.resolve(process.cwd(), "storage.rules"), "utf8");

    testEnv = await initializeTestEnvironment({
      projectId: "demo-lost-and-found",
      firestore: { rules: firestoreRules, host: "127.0.0.1", port: 8080 },
      storage: { rules: storageRules, host: "127.0.0.1", port: 9199 },
    });

    await testEnv.withSecurityRulesDisabled(async (context) => {
      const db = context.firestore();
      await setDoc(doc(db, "items/item-1"), {
        ownerId: "finder-1",
        type: "FOUND",
        title: "Wallet",
      });
      await setDoc(doc(db, "items/item-1/private/details"), {
        sensitiveDetails: ["Green metro card #4412"],
      });
      await setDoc(doc(db, "claims/claim-1"), {
        claimantId: "loser-1",
        finderId: "finder-1",
        status: "VERIFYING",
      });
      await setDoc(doc(db, "claims/claim-1/private/secrets"), {
        expectedAnswers: [{ questionId: "q1", expectedFact: "Green" }],
      });
      await setDoc(doc(db, "notifications/notif-1"), {
        userId: "loser-1",
        title: "Match Found",
        read: false,
      });
    });
  });

  afterAll(async () => {
    if (testEnv) await testEnv.cleanup();
  });

  it("denies unauthenticated access to items, claims, and notifications", async () => {
    const unauth = testEnv.unauthenticatedContext().firestore();
    await assertFails(getDoc(doc(unauth, "items/item-1")));
    await assertFails(getDoc(doc(unauth, "claims/claim-1")));
    await assertFails(getDoc(doc(unauth, "notifications/notif-1")));
  });

  it("denies all client reads and writes to private subcollections", async () => {
    const loser = testEnv.authenticatedContext("loser-1").firestore();
    const finder = testEnv.authenticatedContext("finder-1").firestore();

    await assertFails(getDoc(doc(loser, "items/item-1/private/details")));
    await assertFails(getDoc(doc(finder, "items/item-1/private/details")));
    await assertFails(getDoc(doc(loser, "claims/claim-1/private/secrets")));
    await assertFails(getDoc(doc(finder, "claims/claim-1/private/secrets")));
  });

  it("enforces claim and notification participant isolation", async () => {
    const loser = testEnv.authenticatedContext("loser-1").firestore();
    const outsider = testEnv.authenticatedContext("stranger-9").firestore();

    await assertSucceeds(getDoc(doc(loser, "claims/claim-1")));
    await assertFails(getDoc(doc(outsider, "claims/claim-1")));
    await assertFails(getDoc(doc(outsider, "notifications/notif-1")));

    // Recipient can mark notification read, but cannot alter title or other fields
    await assertSucceeds(updateDoc(doc(loser, "notifications/notif-1"), { read: true }));
    await assertFails(updateDoc(doc(loser, "notifications/notif-1"), { title: "Tampered" }));
  });

  it("denies direct client Storage reads and writes", async () => {
    const userStorage = testEnv.authenticatedContext("finder-1").storage();
    const fileRef = ref(userStorage, "items/finder-1/up-1/photo.webp");
    await assertFails(uploadBytes(fileRef, new Uint8Array([1, 2, 3])));
    await assertFails(getBytes(fileRef));
  });
});
