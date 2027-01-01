import {afterEach, beforeEach, describe, expect, it, vi} from "vitest";
import {askForRelays} from "../src/services/signer/relaySwitch";
import {SWITCH_RELAYS_WAIT_MS} from "../src/services/signer/session";

/** A signer that answers `switch_relays` after `afterMs`, with `moved`, or never when afterMs is null. */
function signer(afterMs: number | null, moved: boolean | Error = true) {
	return {
		switchRelays: () =>
			new Promise<boolean>((resolve, reject) => {
				if (afterMs === null) return;
				setTimeout(() => (moved instanceof Error ? reject(moved) : resolve(moved)), afterMs);
			}),
	};
}

describe("askForRelays", () => {
	beforeEach(() => {
		vi.useFakeTimers();
	});
	afterEach(() => {
		vi.useRealTimers();
	});

	it("uses a fast answer", async () => {
		const asking = askForRelays(signer(200), SWITCH_RELAYS_WAIT_MS);
		await vi.advanceTimersByTimeAsync(200);
		const ask = await asking;
		expect(ask.answered).toBe(true);
		await expect(ask.answer).resolves.toBe(true);
	});

	it("uses a slow answer that still comes within the wait", async () => {
		const asking = askForRelays(signer(SWITCH_RELAYS_WAIT_MS - 1_000), SWITCH_RELAYS_WAIT_MS);
		await vi.advanceTimersByTimeAsync(SWITCH_RELAYS_WAIT_MS - 1_000);
		expect((await asking).answered).toBe(true);
	});

	it("stops waiting for a signer that never answers, so connecting goes on", async () => {
		const asking = askForRelays(signer(null), SWITCH_RELAYS_WAIT_MS);
		let done = false;
		void asking.then(() => (done = true));
		await vi.advanceTimersByTimeAsync(SWITCH_RELAYS_WAIT_MS - 1);
		expect(done).toBe(false);
		await vi.advanceTimersByTimeAsync(1);
		expect((await asking).answered).toBe(false);
	});

	it("still hands over an answer that comes after the wait", async () => {
		const asking = askForRelays(signer(SWITCH_RELAYS_WAIT_MS + 30_000), SWITCH_RELAYS_WAIT_MS);
		await vi.advanceTimersByTimeAsync(SWITCH_RELAYS_WAIT_MS);
		const ask = await asking;
		expect(ask.answered).toBe(false);
		await vi.advanceTimersByTimeAsync(30_000);
		await expect(ask.answer).resolves.toBe(true);
	});

	it("never rejects, even when the signer refuses", async () => {
		const asking = askForRelays(signer(100, new Error("unsupported method")), SWITCH_RELAYS_WAIT_MS);
		await vi.advanceTimersByTimeAsync(100);
		const ask = await asking;
		expect(ask.answered).toBe(true);
		await expect(ask.answer).resolves.toBe(false);
	});
});
