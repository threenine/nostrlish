/**
 * Refusals a remote signer sends when it no longer has a connection for Nostrlish's session key:
 * the connection was revoked, replaced or has expired. Only Bancwr's are known (its
 * `backend/src/nip46.rs` `NOT_CONNECTED` and `EXPIRED`); add other signers' when they are seen,
 * rather than matching loosely and mislabelling other failures.
 */
const CONNECTION_ENDED_PREFIXES = [
	"Not connected: connect with a connection token first",
	"This connection has expired",
];

/**
 * Refusals a remote signer sends when the connection belongs to an identity that is not the one
 * selected in the signer. The connection still works once the writer selects that identity, so it
 * is not ended. Only Symudol's is known; matched by prefix, like the refusals above.
 */
const IDENTITY_NOT_SELECTED_PREFIXES = [
	"This connection belongs to an identity that is not selected in Symudol",
];

/** What a writer is told when their signer has ended Nostrlish's connection. */
export const SIGNER_ENDED_NOTICE =
	"Your signer has ended Nostrlish's connection. Disconnect and connect again in Settings → Nostrlish.";

/** True when `message` is a signer's refusal because the connection has ended. */
export function isConnectionEndedRefusal(message: string): boolean {
	const text = message.trim();
	return CONNECTION_ENDED_PREFIXES.some((prefix) => text.startsWith(prefix));
}

/** True when `message` is a signer's refusal because another identity is selected in it. */
export function isIdentityNotSelectedRefusal(message: string): boolean {
	const text = message.trim();
	return IDENTITY_NOT_SELECTED_PREFIXES.some((prefix) => text.startsWith(prefix));
}

/**
 * Thrown when the remote signer refuses a request because the connection belongs to an identity
 * that is not selected in it. The signer's own words say what to do, so they are shown as they are.
 */
export class SignerIdentityNotSelectedError extends Error {
	constructor(readonly signerMessage: string) {
		super(`Your signer refused: "${signerMessage.trim()}"`);
		this.name = "SignerIdentityNotSelectedError";
	}
}

/** What a writer is told when they stop waiting for their signer. */
export const SIGNER_REQUEST_CANCELLED_NOTICE = "You stopped waiting for your signer.";

/**
 * Thrown when the writer cancels a wait for their signer. The request already sent is not taken
 * back: a late answer to it is ignored.
 */
export class SignerRequestCancelledError extends Error {
	constructor() {
		super(SIGNER_REQUEST_CANCELLED_NOTICE);
		this.name = "SignerRequestCancelledError";
	}
}

/** Thrown when the remote signer refuses a request because it has ended the connection. */
export class SignerConnectionEndedError extends Error {
	constructor(readonly signerMessage: string) {
		super(`${SIGNER_ENDED_NOTICE} Your signer said: "${signerMessage}"`);
		this.name = "SignerConnectionEndedError";
	}
}

/**
 * How nostr-tools' NIP-46 signer reports a request whose answer never arrived: the subscription to
 * the signer's relays closed (on a phone, often because Obsidian was in the background), or the
 * request timed out. Signer answers are ephemeral, so one missed while the subscription was closed
 * cannot be fetched again. Matched by prefix, like the refusals above.
 */
const REPLY_MISSED_PREFIXES = [
	"nostr-tools/nip46: subscription to the remote signer was closed",
	"nostr-tools/nip46: timeout after ",
];

/** What a writer is told when their signer's answer did not arrive. */
export const SIGNER_REPLY_MISSED_NOTICE =
	"Your signer's answer did not reach Nostrlish. It may not have answered within five minutes, or Obsidian may have been in the background when it did. Try again.";

/** True when `message` is nostr-tools reporting that the signer's answer did not arrive. */
export function isReplyMissed(message: string): boolean {
	const text = message.trim();
	return REPLY_MISSED_PREFIXES.some((prefix) => text.startsWith(prefix));
}

/** Thrown when a request to the remote signer was sent but its answer never arrived. */
export class SignerReplyMissedError extends Error {
	constructor(readonly signerMessage: string) {
		super(SIGNER_REPLY_MISSED_NOTICE);
		this.name = "SignerReplyMissedError";
	}
}

/**
 * True for the signer errors that explain themselves, so callers report them as they are rather
 * than wrapping them in what they were doing.
 */
export function isSignerProblem(
	error: unknown,
): error is SignerConnectionEndedError | SignerReplyMissedError | SignerIdentityNotSelectedError | SignerRequestCancelledError {
	return (
		error instanceof SignerConnectionEndedError ||
		error instanceof SignerReplyMissedError ||
		error instanceof SignerIdentityNotSelectedError ||
		error instanceof SignerRequestCancelledError
	);
}
