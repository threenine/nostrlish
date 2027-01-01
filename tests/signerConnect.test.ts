import {afterEach, beforeEach, describe, expect, it, vi} from "vitest";

// Obsidian ships types only: the pending notice needs a Notice that can be hidden.
vi.mock("obsidian", () => ({
	Notice: class {
		hide() {}
	},
}));

// A fake nostr-tools signer. It records the parameters it was built with, answers `connect` and
// `getPublicKey` at once, and answers `switch_relays` after `switchAfterMs`, moving to `newRelays`
// the way nostr-tools does, or never when switchAfterMs is null.
const fake = vi.hoisted(() => ({
	params: [] as Record<string, unknown>[],
	switchAfterMs: null as number | null,
	newRelays: ["wss://relay.diogel.io"],
	created: [] as {bp: {pubkey: string; relays: string[]}}[],
}));
vi.mock("nostr-tools/nip46", () => {
	function bunker(pointer: {pubkey: string; relays: string[]}, params: Record<string, unknown>) {
		fake.params.push(params);
		const signer = {
			bp: {pubkey: pointer.pubkey, relays: [...pointer.relays]},
			sendRequest: async () => "ack",
			getPublicKey: async () => "a".repeat(64),
			switchRelays: () =>
				new Promise<boolean>((resolve) => {
					if (fake.switchAfterMs === null) return;
					setTimeout(() => {
						signer.bp.relays = [...fake.newRelays];
						resolve(true);
					}, fake.switchAfterMs);
				}),
			close: async () => {},
			logout: async () => {},
		};
		fake.created.push(signer);
		return signer;
	}
	return {
		BunkerSigner: {
			fromBunker: (_secret: Uint8Array, pointer: {pubkey: string; relays: string[]}, params: Record<string, unknown>) =>
				bunker(pointer, params),
			fromURI: async (_secret: Uint8Array, _uri: string, params: Record<string, unknown>) =>
				bunker({pubkey: "b".repeat(64), relays: ["wss://relay.nsec.app"]}, params),
		},
		createNostrConnectURI: () => "nostrconnect://fake",
		parseBunkerInput: async () => ({pubkey: "b".repeat(64), relays: ["wss://relay.nsec.app"], secret: null}),
	};
});

import type NostrArticlePublishPlugin from "../main";
import {SignerManager} from "../src/services/signer/SignerManager";
import {SIGNER_APPROVAL_TIMEOUT_MS, SWITCH_RELAYS_WAIT_MS} from "../src/services/signer/session";

function manager() {
	const plugin = {
		configuration: {signer: null as null | {relays: string[]}, signerRelays: []},
		saveConfiguration: vi.fn(async () => {}),
		app: {secretStorage: {getSecret: () => null, setSecret: vi.fn()}},
	} as unknown as NostrArticlePublishPlugin & {configuration: {signer: null | {relays: string[]}}};
	return {manager: new SignerManager(plugin), plugin};
}

/** Connects one way or the other, letting the fake timers run until it is done. */
async function connect(manager: SignerManager, how: "bunker" | "code"): Promise<void> {
	const connecting = how === "bunker" ? manager.connectWithBunker("bunker://fake") : manager.startNostrConnect().done;
	let finished = false;
	void connecting.finally(() => (finished = true)).catch(() => {});
	while (!finished) await vi.advanceTimersByTimeAsync(1_000);
	await connecting;
}

describe("SignerManager connecting", () => {
	beforeEach(() => {
		vi.useFakeTimers();
		fake.params.length = 0;
		fake.created.length = 0;
	});
	afterEach(() => {
		vi.useRealTimers();
	});

	it("gives the writer five minutes to approve, and asks for relays itself", async () => {
		fake.switchAfterMs = 0;
		const {manager: m} = manager();
		await connect(m, "bunker");
		expect(fake.params[0].timeout).toBe(SIGNER_APPROVAL_TIMEOUT_MS);
		expect(fake.params[0].skipSwitchRelays).toBe(true);
	});

	for (const how of ["bunker", "code"] as const) {
		it(`saves the relays from a slow answer within the wait (${how})`, async () => {
			fake.switchAfterMs = SWITCH_RELAYS_WAIT_MS - 2_000;
			const {manager: m, plugin} = manager();
			await connect(m, how);
			expect(plugin.configuration.signer?.relays).toEqual(fake.newRelays);
		});

		it(`connects without an answer, then saves relays that come later (${how})`, async () => {
			fake.switchAfterMs = SWITCH_RELAYS_WAIT_MS + 20_000;
			const {manager: m, plugin} = manager();
			await connect(m, how);
			expect(plugin.configuration.signer?.relays).toEqual(["wss://relay.nsec.app"]);
			await vi.advanceTimersByTimeAsync(20_000);
			expect(plugin.configuration.signer?.relays).toEqual(fake.newRelays);
			expect(m.status()).toMatchObject({kind: "remote", relays: fake.newRelays});
		});

		it(`connects when the signer never answers switch_relays (${how})`, async () => {
			fake.switchAfterMs = null;
			const {manager: m, plugin} = manager();
			await connect(m, how);
			expect(plugin.configuration.signer?.relays).toEqual(["wss://relay.nsec.app"]);
			expect(m.isReady()).toBe(true);
		});
	}

	it("saves only the ws(s) relays from a late answer, so the session can still be restored", async () => {
		fake.switchAfterMs = SWITCH_RELAYS_WAIT_MS + 20_000;
		fake.newRelays = ["wss://relay.diogel.io", "https://not-a-relay.example"];
		try {
			const {manager: m, plugin} = manager();
			await connect(m, "bunker");
			await vi.advanceTimersByTimeAsync(20_000);
			expect(plugin.configuration.signer?.relays).toEqual(["wss://relay.diogel.io"]);
		} finally {
			fake.newRelays = ["wss://relay.diogel.io"];
		}
	});

	it("does not save a late answer for a signer that was replaced since", async () => {
		fake.switchAfterMs = SWITCH_RELAYS_WAIT_MS + 20_000;
		const {manager: m, plugin} = manager();
		await connect(m, "bunker");
		fake.switchAfterMs = null;
		await connect(m, "bunker");
		await vi.advanceTimersByTimeAsync(20_000);
		expect(plugin.configuration.signer?.relays).toEqual(["wss://relay.nsec.app"]);
	});
});
