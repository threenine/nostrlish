import {describe, expect, it, vi} from "vitest";

// Obsidian ships types only: a Notice that records its text, whether it was hidden, and a Cancel
// button that the test can click.
const notices = vi.hoisted(() => [] as {text: string; hidden: boolean; cancel?: () => void}[]);
vi.mock("obsidian", () => ({
	Notice: class {
		private readonly record: {text: string; hidden: boolean; cancel?: () => void};
		messageEl = {
			createEl: (_tag: string, _options: unknown) => ({
				addEventListener: (_type: string, listener: (event: {stopPropagation(): void}) => void) => {
					this.record.cancel = () => listener({stopPropagation: () => {}});
				},
			}),
		};
		constructor(text: string) {
			this.record = {text, hidden: false};
			notices.push(this.record);
		}
		hide() {
			this.record.hidden = true;
		}
	},
}));

import {raceWithCancel, SIGNER_WAIT_HINT, withPendingNotice} from "../src/ui/pending";
import {isSignerProblem, SignerRequestCancelledError} from "../src/services/signer/errors";

describe("raceWithCancel", () => {
	it("settles with the work when nobody cancels", async () => {
		await expect(raceWithCancel(Promise.resolve("signed"), () => {})).resolves.toBe("signed");
		await expect(raceWithCancel(Promise.reject(new Error("refused")), () => {})).rejects.toThrow("refused");
	});

	it("rejects with SignerRequestCancelledError when cancelled, and ignores a late answer", async () => {
		let answer: (value: string) => void = () => {};
		let cancel: () => void = () => {};
		const racing = raceWithCancel(new Promise<string>((resolve) => (answer = resolve)), (c) => (cancel = c));
		cancel();
		answer("signed too late");
		const failure = await racing.catch((error: unknown) => error);
		expect(failure).toBeInstanceOf(SignerRequestCancelledError);
		expect(isSignerProblem(failure)).toBe(true);
	});
});

describe("withPendingNotice", () => {
	it("tells the writer how long Nostrlish waits, and hides the notice when the signer answers", async () => {
		notices.length = 0;
		await expect(withPendingNotice("Open your signer to approve the article.", async () => "signed")).resolves.toBe("signed");
		expect(notices[0].text).toBe(`Open your signer to approve the article. ${SIGNER_WAIT_HINT}`);
		expect(notices[0].hidden).toBe(true);
	});

	it("stops waiting when the writer selects Cancel, and hides the notice", async () => {
		notices.length = 0;
		const waiting = withPendingNotice("Open your signer to approve the article.", () => new Promise<string>(() => {}));
		notices[0].cancel?.();
		await expect(waiting).rejects.toBeInstanceOf(SignerRequestCancelledError);
		expect(notices[0].hidden).toBe(true);
	});
});
