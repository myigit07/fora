// A message meant for the user as-is (Turkish, no internals). Pure module (no Node
// APIs) so client-shared code such as src/lib/money can throw it. Server actions
// turn errors into `{ error }` text via actionErrorMessage (src/lib/action-error.ts):
// only a UserError is shown verbatim, anything else becomes a generic message with
// a reference code.
export class UserError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "UserError";
  }
}
