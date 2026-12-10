"use client";

import { getApps, initializeApp, type FirebaseApp } from "firebase/app";
import { getAuth, GoogleAuthProvider, type Auth } from "firebase/auth";
import { getFirestore, type Firestore } from "firebase/firestore";
import { getMessaging, isSupported, type Messaging } from "firebase/messaging";
import { getClientEnv } from "@/config/env";

let clientApp: FirebaseApp | null = null;

export function isFirebaseConfigured(): boolean {
  const env = getClientEnv();
  return Boolean(env.NEXT_PUBLIC_FIREBASE_API_KEY && env.NEXT_PUBLIC_FIREBASE_PROJECT_ID);
}

export function getFirebaseClientApp(): FirebaseApp {
  if (clientApp) return clientApp;
  const existing = getApps();
  if (existing.length > 0 && existing[0]) {
    clientApp = existing[0];
    return clientApp;
  }
  const env = getClientEnv();
  clientApp = initializeApp({
    apiKey: env.NEXT_PUBLIC_FIREBASE_API_KEY || "demo-api-key",
    authDomain: env.NEXT_PUBLIC_FIREBASE_AUTH_DOMAIN || "localhost",
    projectId: env.NEXT_PUBLIC_FIREBASE_PROJECT_ID || "demo-lost-and-found",
    storageBucket: env.NEXT_PUBLIC_FIREBASE_STORAGE_BUCKET || "demo-lost-and-found.appspot.com",
    messagingSenderId: env.NEXT_PUBLIC_FIREBASE_MESSAGING_SENDER_ID || "000000000000",
    appId: env.NEXT_PUBLIC_FIREBASE_APP_ID || "1:000000000000:web:demo",
  });
  return clientApp;
}

export function getClientAuth(): Auth {
  return getAuth(getFirebaseClientApp());
}

export function getGoogleProvider(): GoogleAuthProvider {
  const provider = new GoogleAuthProvider();
  provider.setCustomParameters({ prompt: "select_account" });
  return provider;
}

export function getClientDb(): Firestore {
  return getFirestore(getFirebaseClientApp());
}

export async function getClientMessagingIfSupported(): Promise<Messaging | null> {
  if (typeof window === "undefined") return null;
  const supported = await isSupported();
  if (!supported) return null;
  return getMessaging(getFirebaseClientApp());
}
