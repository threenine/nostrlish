import {Notice} from "obsidian";
import {SignerRequestCancelledError} from "../services/signer/errors";

/** Told to the writer under every wait for their signer. */
export const SIGNER_WAIT_HINT = "Nostrlish waits up to five minutes.";

/**
 * Shows a notice that stays up while `work` runs, for requests that wait on the user's remote
 * signer, with a Cancel button. Hides it whether `work` succeeds, fails or is cancelled.
 */
export async function withPendingNotice<T>(message: string, work: () => Promise<T>): Promise<T> {
	const notice = new Notice(`${message} ${SIGNER_WAIT_HINT}`, 0);
	try {
		return await raceWithCancel(work(), (cancel) => {
			// Older Obsidian builds have no messageEl; they show the notice without the button.
			const button = notice.messageEl?.createEl("button", {text: "Cancel", cls: "obstrlish-notice-cancel"});
			button?.addEventListener("click", (event) => {
				// A click on a notice would otherwise also hide it.
				event.stopPropagation();
				cancel();
			});
		});
	} finally {
		notice.hide();
	}
}

/**
 * Settles with `work`, unless the `cancel` handed to `register` is called first: then rejects with
 * SignerRequestCancelledError. `work` keeps running, because a request already sent to the signer
 * cannot be taken back; its late result is ignored.
 */
export function raceWithCancel<T>(work: Promise<T>, register: (cancel: () => void) => void): Promise<T> {
	return new Promise<T>((resolve, reject) => {
		let settled = false;
		const settle = (finish: () => void) => {
			if (settled) return;
			settled = true;
			finish();
		};
		register(() => settle(() => reject(new SignerRequestCancelledError())));
		work.then(
			(value) => settle(() => resolve(value)),
			(error: unknown) => settle(() => reject(error instanceof Error ? error : new Error(String(error)))),
		);
	});
}
