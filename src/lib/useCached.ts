// Keeps the last loaded data in memory so a screen opens at once, then refreshes quietly.
import { useCallback, useState, type Dispatch, type SetStateAction } from "react";
import { supabase } from "@/integrations/supabase/client";

const store = new Map<string, unknown>();
let owner: string | null = null;

// Never show one account's data to another.
supabase.auth.onAuthStateChange((_event, session) => {
  const id = session?.user?.id ?? null;
  if (id !== owner) { if (owner) store.clear(); owner = id; }
});

export const hasCached = (key: string) => store.has(key);

export function useCached<T>(key: string, initial: T): [T, Dispatch<SetStateAction<T>>] {
  const [value, setValue] = useState<T>(() => (store.has(key) ? (store.get(key) as T) : initial));
  const set = useCallback<Dispatch<SetStateAction<T>>>((next) => {
    setValue((prev) => {
      const resolved = typeof next === "function" ? (next as (p: T) => T)(prev) : next;
      store.set(key, resolved);
      return resolved;
    });
  }, [key]);
  return [value, set];
}
