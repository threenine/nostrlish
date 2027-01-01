// Asking a remote signer which relays to use (NIP-46 `switch_relays`), with a limit of our own.
// nostr-tools applies one timeout to every request on a signer, and that timeout is long so the
// writer has time to approve; `switch_relays` needs no approval, so it gets a short wait here.

/** The part of nostr-tools' BunkerSigner this needs. */
export interface RelaySwitcher {
	/** Resolves true when the signer named other relays and they are now in use; false otherwise. */
	switchRelays(): Promise<boolean>;
}

export interface RelaySwitchAsk {
	/** True when the signer answered within the wait. */
	answered: boolean;
	/**
	 * Resolves once the signer answers, however late: true when it moved to other relays. Never
	 * rejects. An answer after the wait can change the signer's relays after the session is saved.
	 */
	answer: Promise<boolean>;
}

/**
 * Asks the signer for its relays and waits up to `waitMs` for the answer. Never rejects: a signer
 * that refuses or ignores `switch_relays` still connects, on the relays it was reached on.
 */
export async function askForRelays(signer: RelaySwitcher, waitMs: number): Promise<RelaySwitchAsk> {
	const answer = signer.switchRelays().catch(() => false);
	let timer: number | undefined;
	const waited = new Promise<"waited">((resolve) => {
		timer = window.setTimeout(() => resolve("waited"), waitMs);
	});
	const first = await Promise.race([answer.then(() => "answered" as const), waited]);
	window.clearTimeout(timer);
	return {answered: first === "answered", answer};
}
