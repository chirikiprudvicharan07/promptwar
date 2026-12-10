export function throwIfSupabaseError(error: { message: string } | null, operation: string): void {
  if (error) {
    throw new Error(`Supabase ${operation} failed: ${error.message}`);
  }
}
