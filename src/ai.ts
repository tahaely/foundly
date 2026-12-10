import { isConfigured, supabase } from "./lib";

export interface ListingSuggestion {
  title: string;
  description: string;
  category: "electronics" | "accessories" | "bags" | "cards" | "keys" | "clothing" | "other";
  tags: string[];
  characteristics: string[];
}

const unavailable = "Listing assistant is unavailable.";

export async function generateListing(file: File): Promise<ListingSuggestion> {
  if (!isConfigured) throw new Error(unavailable);
  if (!["image/jpeg", "image/png", "image/webp"].includes(file.type)) {
    throw new Error("Choose a JPEG, PNG, or WebP image.");
  }
  if (file.size === 0 || file.size > 4 * 1024 * 1024) {
    throw new Error("Choose a non-empty image of at most 4 MiB.");
  }

  const image = await new Promise<string>((resolve, reject) => {
    const reader = new FileReader();
    const fail = () => reject(new Error("Could not read the image."));
    reader.onerror = fail;
    reader.onabort = fail;
    reader.onload = () => {
      if (typeof reader.result === "string") resolve(reader.result);
      else fail();
    };
    reader.readAsDataURL(file);
  });

  const { data, error } = await supabase.functions.invoke<ListingSuggestion>("listing-assistant", {
    body: { image },
  });
  if (error) {
    const response: unknown = "context" in error ? error.context : undefined;
    if (response instanceof Response) {
      const payload = await response.json().catch(() => null);
      if (typeof payload?.error === "string" && payload.error.length <= 160) {
        throw new Error(payload.error);
      }
      if (response.status === 401) throw new Error("Sign in to use the listing assistant.");
      if (response.status === 429) throw new Error("Too many requests. Try again shortly.");
    }
    throw new Error(unavailable);
  }
  if (!data) throw new Error(unavailable);
  return data;
}
