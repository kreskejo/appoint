// Deleting a remote booking resource is idempotent when the provider reports it already gone.
export function assertSuccessfulDeletion({ status }: Pick<Response, "status">) {
  if ((status >= 200 && status < 300) || status === 404 || status === 410) return;
  throw new Error(`Provider rejected deletion (HTTP ${status})`);
}
