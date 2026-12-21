// Browser-side helper for calling our own JSON API from client components.

type ApiError = { error?: { message?: string; issues?: { path: PropertyKey[]; message: string }[] } };

/** POSTs (or PATCHes) JSON and returns the parsed body, or throws an Error with a readable message. */
export async function sendJson<T>(url: string, body: unknown, method: "POST" | "PATCH" = "POST"): Promise<T> {
  const res = await fetch(url, {
    method,
    headers: { "content-type": "application/json" },
    body: JSON.stringify(body),
  });
  const data = (await res.json().catch(() => ({}))) as T & ApiError;
  if (!res.ok) {
    const issue = data.error?.issues?.[0];
    throw new Error(issue ? `${issue.path.join(".") || "input"}: ${issue.message}` : data.error?.message ?? "Request failed");
  }
  return data;
}
