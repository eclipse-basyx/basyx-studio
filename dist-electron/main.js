import { spawn as e } from "node:child_process";
import { randomBytes as t } from "node:crypto";
import { existsSync as n } from "node:fs";
import { mkdir as r, readFile as i, rm as a, writeFile as o } from "node:fs/promises";
import { createServer as s } from "node:net";
import { join as c } from "node:path";
import { BrowserWindow as l, app as u, dialog as d, ipcMain as f, nativeImage as p, protocol as m, safeStorage as h, session as ee, shell as te } from "electron";
var ne = {
	name: "studio",
	version: "0.2.3",
	private: !0,
	productName: "BaSyx Studio",
	type: "module",
	main: "dist-electron/main.js",
	scripts: {
		build: "pnpm apps:bundle && nuxt build",
		"build:electron": "pnpm build:electron:app && electron-builder --publish never",
		"build:electron:app": "pnpm apps:bundle && nuxt build --envName electron",
		"build:electron:linux": "pnpm build:electron:app && electron-builder --linux --publish never",
		"build:electron:mac": "pnpm build:electron:app && electron-builder --mac --publish never",
		"build:electron:win": "node scripts/require-build-platform.mjs win32 && pnpm build:electron:app && electron-builder --win --x64 --arm64 --publish never",
		dev: "nuxt dev",
		"dev:electron": "nuxt dev --envName electron",
		generate: "nuxt generate",
		preview: "nuxt preview",
		postinstall: "nuxt prepare",
		lint: "eslint",
		"lint:fix": "eslint --fix",
		"lint:md": "markdownlint-cli2",
		"lint:links": "node scripts/check-markdown-links.mjs",
		"i18n:check": "node scripts/check-i18n.mjs",
		"testenv:up": "docker compose -f test-setup/docker-compose.yaml up -d --wait --wait-timeout 300",
		"testenv:down": "docker compose -f test-setup/docker-compose.yaml --profile large --profile demo down -v",
		"testenv:smoke": "node test-setup/smoke-test.mjs",
		"testenv:fixtures": "node test-setup/fixtures/generate-fixtures.mjs && node test-setup/fixtures/generate-models3d.mjs && node test-setup/fixtures/generate-file-previews.mjs && node test-setup/fixtures/generate-nameplate.mjs && node test-setup/fixtures/generate-technical-data.mjs && node test-setup/fixtures/generate-asset-interfaces.mjs",
		"testenv:large": "node test-setup/fixtures/generate-fixtures.mjs --large && docker compose -f test-setup/docker-compose.yaml --profile large up -d --wait --wait-timeout 600 basyx-large",
		"testenv:demo": "node examples/apps/fleet-atlas/demo/generate-fleet.mjs && docker compose -f test-setup/docker-compose.yaml --profile demo up -d --wait --wait-timeout 600 basyx-demo",
		"testenv:demo:live": "node examples/apps/fleet-atlas/demo/simulate.mjs",
		"apps:build": "node scripts/build-example-apps.mjs",
		"apps:bundle": "node scripts/build-example-apps.mjs apps server/bundled-apps",
		typecheck: "nuxt typecheck && pnpm --filter \"./apps/*\" --filter \"./packages/*\" --filter \"./examples/apps/*\" --if-present run typecheck",
		test: "vitest run",
		"test:watch": "vitest",
		"db:generate": "drizzle-kit generate",
		"test:integration": "STUDIO_TESTENV=1 vitest run",
		"test:e2e:web": "playwright test -c test/e2e/web.config.ts",
		"test:e2e:desktop": "playwright test -c test/e2e/desktop.config.ts",
		"test:e2e:origins": "playwright test -c test/e2e/origins.config.ts",
		"build:electron:dir": "pnpm build:electron:app && electron-builder --dir --publish never"
	},
	dependencies: {
		"@aas-core-works/aas-core3.1-typescript": "^1.1.0",
		"@agentclientprotocol/claude-agent-acp": "0.113.0",
		"@agentclientprotocol/codex-acp": "2.12.1",
		"@agentclientprotocol/sdk": "2.12.0",
		"@electric-sql/pglite": "^0.6.1",
		"@mdi/font": "7.4.47",
		"@nuxtjs/i18n": "^10.7.0",
		"@pinia/colada": "2.0.0",
		"@pinia/colada-nuxt": "1.2.1",
		"@plantuml/core": "^1.2026.10",
		"aas-package3-typescript": "^1.2.0",
		ajv: "^8.20.0",
		"ajv-formats": "^3.0.1",
		"basyx-typescript-sdk": "^2.4.3",
		"drizzle-orm": "^0.45.4",
		fflate: "^0.8.3",
		"grid-layout-plus": "1.1.1",
		jsqr: "1.4.0",
		"monaco-editor": "^0.58.0",
		"node-forge": "^1.4.4",
		nuxt: "^4.7.1",
		"openid-client": "^6.9.1",
		pg: "^8.23.1",
		"pglite-pg18": "npm:@electric-sql/pglite@0.5.17",
		"pglite-tools-pg18": "npm:@electric-sql/pglite-tools@0.4.17",
		pinia: "^4.1.0",
		semver: "^7.8.6",
		undici: "^8.14.0",
		uqr: "0.1.3",
		vue: "^3.5.46",
		vuetify: "^4.2.6",
		"vuetify-nuxt-module": "1.0.0-rc.7",
		yaml: "^2.9.1",
		zod: "^4.6.7"
	},
	devDependencies: {
		"@basyx/file-viewer": "workspace:*",
		"@basyx/studio-app-kit": "workspace:*",
		"@basyx/studio-sdk": "workspace:*",
		"@electric-sql/pglite-tools": "^0.5.1",
		"@intlify/message-compiler": "^11.4.24",
		"@nuxt/eslint": "^1.17.0",
		"@nuxt/fonts": "^1.2.2",
		"@pinia/nuxt": "^1.0.3",
		"@playwright/test": "1.65.1",
		"@types/node-forge": "^1.3.14",
		"@types/pg": "^8.23.1",
		"@types/semver": "^7.8.0",
		"@vuetify/mcp": "^0.12.2",
		"drizzle-kit": "^0.31.11",
		electron: "^45.6.0",
		"electron-builder": "^26.18.0",
		esbuild: "0.28.2",
		eslint: "^10.12.0",
		"eslint-config-vuetify": "^4.7.2",
		"markdown-link-check": "^3.15.0",
		"markdownlint-cli2": "^0.24.2",
		"nuxt-electron": "^0.7.0",
		pnpm: "12.25.1",
		sass: "^1.108.2",
		typescript: "^6.0.3",
		"vite-plugin-electron": "^1.2.0",
		"vite-plugin-electron-renderer": "^1.0.0",
		vitest: "^5.1.2",
		"vue-tsc": "^3.3.12",
		wasmoon: "1.16.0"
	},
	build: {
		copyright: "Copyright (C) 2026 the Eclipse BaSyx Authors",
		artifactName: "${productName}-${version}-${os}-${arch}.${ext}",
		directories: { output: "dist" },
		files: [
			".output/**/*",
			"dist-electron/**/*",
			"package.json"
		],
		extraResources: [{
			from: "node_modules/deno",
			to: "deno",
			filter: ["deno", "deno.exe"]
		}],
		mac: {
			icon: "build/icon.icns",
			category: "public.app-category.developer-tools",
			target: [{
				target: "dmg",
				arch: ["arm64"]
			}, {
				target: "zip",
				arch: ["arm64"]
			}]
		},
		win: { target: "nsis" },
		nsis: { buildUniversalInstaller: !1 },
		linux: {
			category: "Development",
			target: [{
				target: "AppImage",
				arch: ["x64", "arm64"]
			}]
		}
	},
	packageManager: "pnpm@12.25.1+sha512.a6c677d7034d3d79af136f33db33cd6d4133d73fa565a06bd64a8f096d2537dd87a08d68e18ff377771ff51c18e2ec31be03b44670eb19e241890eae3aed016a",
	devEngines: { runtime: {
		name: "deno",
		version: "2.9.6",
		onFail: "download"
	} }
};
// node_modules/.pnpm/zod@4.6.7/node_modules/zod/v4/core/util.js
function re(e) {
	let t = Object.values(e).filter((e) => typeof e == "number");
	return Object.entries(e).filter(([e, n]) => t.indexOf(+e) === -1).map(([e, t]) => t);
}
function ie(e, t = "|") {
	return e.map((e) => Ce(e)).join(t);
}
function ae(e, t) {
	return typeof t == "bigint" ? t.toString() : t;
}
var oe = class {
	constructor(e) {
		this._getter = e, this._value = void 0;
	}
	get value() {
		let e = this._getter;
		return e !== void 0 && (this._value = e(), this._getter = void 0), this._value;
	}
};
function se(e) {
	return new oe(e);
}
function ce(e) {
	return e == null;
}
function le(e) {
	let t = +!!e.startsWith("^"), n = e.endsWith("$") ? e.length - 1 : e.length;
	return e.slice(t, n);
}
function g(e, t, n) {
	Object.defineProperty(e, t, {
		value: n,
		writable: !0,
		enumerable: !0,
		configurable: !0
	});
}
function ue(e) {
	let t = Object.getOwnPropertyDescriptor(e, "shape");
	return t?.get ? t.get.raw : t?.value;
}
function _(e) {
	return ue(e._zod.def) ?? e._zod.def.shape;
}
function de(e, t, n) {
	Object.defineProperty(e, t, {
		get() {
			let e = n();
			return g(this, t, e), e;
		},
		enumerable: !0,
		configurable: !0
	});
}
function fe(e, t, n) {
	t in e ? g(e, t, n) : e[t] = n;
}
function v(e, t, n, r) {
	let i = _(t);
	for (let a of n) {
		let n = Object.getOwnPropertyDescriptor(i, a);
		n.enumerable && (n.get ? de(e, a, () => {
			let e = t._zod.def.shape[a];
			return r ? r(e, a) : e;
		}) : fe(e, a, r ? r(n.value, a) : n.value));
	}
}
function pe(e, t) {
	for (let n of Reflect.ownKeys(t)) {
		let r = Object.getOwnPropertyDescriptor(t, n);
		r.enumerable && (r.get ? de(e, n, () => t[n]) : fe(e, n, r.value));
	}
}
function y(...e) {
	let t = {};
	for (let n of e) {
		let e = Object.getOwnPropertyDescriptors(n);
		Object.assign(t, e);
	}
	return Object.defineProperties({}, t);
}
function me(e) {
	return JSON.stringify(e);
}
function he(e) {
	return e.toLowerCase().trim().replace(/[^\w\s-]/g, "").replace(/[\s_-]+/g, "-").replace(/^-+|-+$/g, "");
}
var ge = "captureStackTrace" in Error ? Error.captureStackTrace : (...e) => {};
function _e(e) {
	return typeof e == "object" && !!e && !Array.isArray(e);
}
var ve = /* @__PURE__*/ se(() => {
	if (j.jitless || typeof navigator < "u" && navigator?.userAgent?.includes("Cloudflare")) return !1;
	try {
		return Function(""), !0;
	} catch {
		return !1;
	}
});
function ye(e) {
	if (_e(e) === !1) return !1;
	let t = e.constructor;
	if (t === void 0 || typeof t != "function") return !0;
	let n = t.prototype;
	return _e(n) !== !1 && Object.prototype.hasOwnProperty.call(n, "isPrototypeOf") !== !1;
}
function be(e) {
	return ye(e) ? { ...e } : Array.isArray(e) ? [...e] : e instanceof Map ? new Map(e) : e instanceof Set ? new Set(e) : e;
}
var xe = /* @__PURE__*/ new Set([
	"string",
	"number",
	"symbol"
]);
function Se(e) {
	return e.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}
function b(e, t, n) {
	let r = new e._zod.constr(t ?? e._zod.def);
	return (!t || n?.parent) && (r._zod.parent = e), r;
}
function x(e) {
	let t = e;
	if (!t) return {};
	if (typeof t == "string") return { error: () => t };
	if (t?.message !== void 0) {
		if (t?.error !== void 0) throw Error("Cannot specify both `message` and `error` params");
		t.error = t.message;
	}
	return delete t.message, typeof t.error == "string" ? {
		...t,
		error: () => t.error
	} : t;
}
function Ce(e) {
	return typeof e == "bigint" ? e.toString() + "n" : typeof e == "string" ? `"${e}"` : `${e}`;
}
function we(e) {
	return Object.keys(e).filter((t) => e[t]._zod.optin !== void 0 && e[t]._zod.optout === "optional");
}
var Te = {
	safeint: [-(2 ** 53 - 1), 2 ** 53 - 1],
	int32: [-0x80000000, 0x7fffffff],
	uint32: [0, 0xffffffff],
	float32: [-34028234663852886e22, 34028234663852886e22],
	float64: [-Number.MAX_VALUE, Number.MAX_VALUE]
}, Ee = {
	int64: [/* @__PURE__*/ BigInt("-9223372036854775808"), /* @__PURE__*/ BigInt("9223372036854775807")],
	uint64: [/* @__PURE__*/ BigInt(0), /* @__PURE__*/ BigInt("18446744073709551615")]
};
function De(e, t) {
	let n = e._zod.def, r = n.checks;
	if (r && r.length > 0) throw Error(".pick() cannot be used on object schemas containing refinements");
	let i = {};
	return v(i, e, Oe(e, t)), b(e, y(n, {
		shape: i,
		checks: []
	}));
}
function Oe(e, t) {
	let n = _(e), r = [];
	for (let e of Reflect.ownKeys(t)) {
		if (!Object.getOwnPropertyDescriptor(n, e)?.enumerable) throw Error(`Unrecognized key: "${String(e)}"`);
		t[e] && r.push(e);
	}
	return r;
}
function ke(e, t) {
	let n = e._zod.def, r = n.checks;
	if (r && r.length > 0) throw Error(".omit() cannot be used on object schemas containing refinements");
	let i = new Set(Oe(e, t)), a = {};
	return v(a, e, Reflect.ownKeys(_(e)).filter((e) => !i.has(e))), b(e, y(n, {
		shape: a,
		checks: []
	}));
}
function Ae(e, t) {
	if (!ye(t)) throw Error("Invalid input to extend: expected a plain object");
	let n = e._zod.def.checks;
	if (n && n.length > 0) {
		let n = _(e);
		for (let e of Reflect.ownKeys(t)) if (Object.getOwnPropertyDescriptor(n, e) !== void 0) throw Error("Cannot overwrite keys on object schemas containing refinements. Use `.safeExtend()` instead.");
	}
	return b(e, y(e._zod.def, { shape: je(e, t) }));
}
function je(e, t) {
	let n = {};
	return v(n, e, Reflect.ownKeys(_(e))), pe(n, t), n;
}
function Me(e, t) {
	if (!ye(t)) throw Error("Invalid input to safeExtend: expected a plain object");
	return b(e, y(e._zod.def, { shape: je(e, t) }));
}
function Ne(e, t) {
	if (!t?._zod?.def) throw Error("Invalid input to merge: expected an object schema. To merge a plain shape, use `.extend()`.");
	if (e._zod.def.checks?.length) throw Error(".merge() cannot be used on object schemas containing refinements. Use .safeExtend() instead.");
	let n = {};
	return v(n, e, Reflect.ownKeys(_(e))), v(n, t, Reflect.ownKeys(_(t))), b(e, y(e._zod.def, {
		shape: n,
		get catchall() {
			return t._zod.def.catchall;
		},
		checks: t._zod.def.checks ?? []
	}));
}
function Pe(e, t, n, r = "partial") {
	let i = t._zod.def.checks;
	if (i && i.length > 0) throw Error(`.${r}() cannot be used on object schemas containing refinements`);
	let a = n ? new Set(Oe(t, n)) : void 0, o = {};
	return v(o, t, Reflect.ownKeys(_(t)), e && ((t, n) => a && !a.has(n) ? t : new e({
		type: "optional",
		innerType: t
	}))), b(t, y(t._zod.def, {
		shape: o,
		checks: []
	}));
}
function Fe(e, t, n) {
	let r = n ? new Set(Oe(t, n)) : void 0, i = {};
	return v(i, t, Reflect.ownKeys(_(t)), (t, n) => r && !r.has(n) ? t : new e({
		type: "nonoptional",
		innerType: t
	})), b(t, y(t._zod.def, { shape: i }));
}
function S(e, t = 0) {
	if (e.aborted === !0) return !0;
	for (let n = t; n < e.issues.length; n++) if (e.issues[n]?.continue !== !0) return !0;
	return !1;
}
function Ie(e, t = 0) {
	if (e.aborted === !0) return !0;
	for (let n = t; n < e.issues.length; n++) if (e.issues[n]?.continue === !1) return !0;
	return !1;
}
function Le(e, t) {
	return t.map((t) => {
		var n;
		return (n = t).path ?? (n.path = []), t.path.unshift(e), t;
	});
}
function C(e) {
	return typeof e == "string" ? e : e?.message;
}
function Re(e) {
	let t = [];
	for (let n of e ?? []) {
		let e = n._zod.def;
		if (!/_(length|size)$|_equals$/.test(e.check)) break;
		let r = e.maximum ?? e.length ?? e.size;
		r >= 0 && t.push([r, n]);
	}
	return t;
}
function ze(e, t, n) {
	var r;
	for (let i = t; i < e.length; i++) (r = e[i]).schema ?? (r.schema = n);
}
function w(e, t, n) {
	var r;
	let i = e.inst?._zod?.traits;
	i?.has("$ZodType") && (i.has("$ZodCheck") ? (r = e).schema ?? (r.schema = e.inst) : e.schema = e.inst);
	let a = e.schema === e.inst ? void 0 : e.schema?._zod.def?.error, o = e.message ? e.message : C(e.inst?._zod.def?.error?.(e)) ?? C(a?.(e)) ?? C(t?.error?.(e)) ?? C(n.customError?.(e)) ?? C(n.localeError?.(e)) ?? "Invalid input", s = {};
	for (let t of Object.keys(e)) t !== "inst" && t !== "schema" && t !== "continue" && t !== "input" && t !== "__proto__" && (s[t] = e[t]);
	return s.path ??= [], s.message = o, t?.reportInput && (s.input = e.input), s;
}
var Be = /[\uD800-\uDBFF]/;
function Ve(e) {
	let t = e.length;
	if (!Be.test(e)) return t;
	let n = t;
	for (let r = 0; r < t - 1; r++) (e.charCodeAt(r) & 64512) == 55296 && (e.charCodeAt(r + 1) & 64512) == 56320 && (n--, r++);
	return n;
}
function He(e) {
	return Array.isArray(e) ? "array" : typeof e == "string" ? "string" : "unknown";
}
function Ue(e) {
	let t = typeof e;
	switch (t) {
		case "number": return Number.isNaN(e) ? "nan" : "number";
		case "object": {
			if (e === null) return "null";
			if (Array.isArray(e)) return "array";
			let t = e;
			if (t && Object.getPrototypeOf(t) !== Object.prototype && "constructor" in t && t.constructor) return t.constructor.name;
		}
	}
	return t;
}
function T(...e) {
	let [t, n, r] = e;
	return typeof t == "string" ? {
		message: t,
		code: "custom",
		input: n,
		inst: r
	} : { ...t };
}
function We(e, t) {
	for (let n in t) {
		let r = Object.getOwnPropertyDescriptor(t, n);
		r.get ? Object.defineProperty(e, n, {
			...r,
			enumerable: !1
		}) : qe(e, n, r.value);
	}
}
function E(e, t, n, r = !0) {
	return Object.defineProperty(e, t, {
		configurable: !0,
		writable: !0,
		enumerable: r,
		value: n
	}), n;
}
function Ge(e, t, n) {
	return E(e, t, n, !1);
}
/* @__NO_SIDE_EFFECTS__ */
function Ke(e, t) {
	for (let n in e) {
		let r = e[n];
		Object.defineProperty(t, n, {
			configurable: !0,
			enumerable: !0,
			get() {
				return E(this, n, r(this));
			},
			set(e) {
				E(this, n, e);
			}
		});
	}
	return t;
}
function qe(e, t, n) {
	Object.defineProperty(e, t, {
		configurable: !0,
		get() {
			return this == null ? n : E(this, t, n.bind(this));
		},
		set(e) {
			E(this, t, e);
		}
	});
}
function Je(e, t) {
	let n = Object.getPrototypeOf(e);
	return t in n ? void 0 : n;
}
var Ye, D = !1, Xe = {
	configurable: !0,
	get() {
		D = !0;
	}
};
function O(e, t, n) {
	let r = Object.getPrototypeOf(e._zod);
	t in r && Ye !== e._zod ? Ye = void 0 : (Ye = e._zod, Object.defineProperty(r, t, {
		configurable: !0,
		get() {
			Object.defineProperty(this, t, Xe);
			let e = D;
			D = !1;
			try {
				let r = n(this);
				return D ? delete this[t] : Object.defineProperty(this, t, {
					configurable: !0,
					writable: !0,
					value: r
				}), D ||= e, r;
			} catch (n) {
				throw delete this[t], D ||= e, n;
			}
		},
		set(e) {
			Object.defineProperty(this, t, {
				configurable: !0,
				writable: !0,
				value: e
			});
		}
	}));
}
function Ze(e, t, n, r) {
	let i = Je(e, t);
	i && Object.defineProperty(i, t, {
		configurable: !0,
		get() {
			let e = {
				configurable: !0,
				writable: !0,
				enumerable: r,
				value: void 0
			};
			return Object.defineProperty(this, t, e), e.value = n(this), Object.defineProperty(this, t, e), e.value;
		},
		set(e) {
			Object.defineProperty(this, t, {
				configurable: !0,
				writable: !0,
				enumerable: r,
				value: e
			});
		}
	});
}
var Qe = "~constantCatch";
function $e(e) {
	let t = () => e;
	return t[Qe] = !0, t;
}
// node_modules/.pnpm/zod@4.6.7/node_modules/zod/v4/core/core.js
var et, tt = {
	value: void 0,
	enumerable: !1
}, nt = "captureStackTrace" in Error ? Error : null;
function rt(e) {
	let t = nt;
	if (t) {
		let n = t.stackTraceLimit;
		if (typeof n == "number") {
			try {
				t.stackTraceLimit = 0;
			} catch {
				return nt = null, new e();
			}
			try {
				return new e();
			} finally {
				t.stackTraceLimit = n;
			}
		}
	}
	return new e();
}
/* @__NO_SIDE_EFFECTS__ */
function k(e, t, n, r) {
	let i = {};
	function a(e) {
		this.def = e, this.constr = d, this.traits = /* @__PURE__ */ new Set();
	}
	a.prototype = i;
	let o = n, s = o && /* @__PURE__ */ new WeakSet();
	function c(n, r) {
		if (!n._zod) {
			tt.value = new a(r);
			try {
				Object.defineProperty(n, "_zod", tt);
			} finally {
				tt.value = void 0;
			}
		} else if (n._zod.traits.has(e)) return;
		if (n._zod.traits.add(e), t(n, r), s) {
			let e = Object.getPrototypeOf(n), t = n._zod.constr.prototype, r = e;
			for (; r && r !== t;) r = Object.getPrototypeOf(r);
			let i = r ?? e;
			s.has(i) || (s.add(i), We(i, o));
		}
		let i = d.prototype;
		for (let e in i) Object.prototype.hasOwnProperty.call(i, e) && (e in n || (n[e] = i[e].bind(n)));
	}
	let l = r?.Parent ?? Object;
	class u extends l {}
	Object.defineProperty(u, "name", { value: e });
	function d(e) {
		let t = r?.Parent ? rt(u) : this;
		c(t, e);
		let n = t._zod.deferred;
		if (n) {
			for (let e of n) e();
			t._zod.deferred = void 0;
		}
		let i = globalThis.__zod_globalConfig?.postProcessor;
		return i && i(t), t;
	}
	return Object.defineProperty(d, "init", { value: c }), Object.defineProperty(d, Symbol.hasInstance, { value: (t) => r?.Parent && t instanceof r.Parent ? !0 : t?._zod?.traits?.has(e) }), Object.defineProperty(d, "name", { value: e }), d;
}
var A = class extends Error {
	constructor() {
		super("Encountered Promise during synchronous parse. Use .parseAsync() instead.");
	}
}, it = class extends Error {
	constructor(e) {
		super(`Encountered unidirectional transform during encode: ${e}`), this.name = "ZodEncodeError";
	}
};
(et = globalThis).__zod_globalConfig ?? (et.__zod_globalConfig = {});
var j = globalThis.__zod_globalConfig;
function M(e) {
	return e && Object.assign(j, e), j;
}
// node_modules/.pnpm/zod@4.6.7/node_modules/zod/v4/core/errors.js
function at() {
	let e = this._zod;
	return e.message ??= JSON.stringify(e.def, ae, 2), e.message;
}
function ot(e) {
	this._zod.message = e;
}
var st = {
	get: at,
	set: ot,
	enumerable: !0,
	configurable: !0
}, ct = {
	value: void 0,
	enumerable: !1
}, lt = /* @__PURE__ */ new WeakSet([Object.prototype, Error.prototype]), ut = /* @__PURE__ */ k("$ZodError", (e, t) => {
	e.name = "$ZodError", ct.value = t, Object.defineProperty(e, "issues", ct), ct.value = void 0, Object.defineProperty(e, "message", st);
	let n = Object.getPrototypeOf(e);
	lt.has(n) || (lt.add(n), Object.defineProperty(n, "toString", {
		configurable: !0,
		enumerable: !1,
		get() {
			let e = () => this.message;
			return Object.defineProperty(this, "toString", {
				value: e,
				configurable: !0,
				writable: !0
			}), e;
		},
		set(e) {
			Object.defineProperty(this, "toString", {
				value: e,
				configurable: !0,
				writable: !0
			});
		}
	}));
});
function dt(e, t, n) {
	return Object.prototype.hasOwnProperty.call(e, t) || (t === "__proto__" ? Object.defineProperty(e, t, {
		value: n(),
		writable: !0,
		enumerable: !0,
		configurable: !0
	}) : e[t] = n()), e[t];
}
function ft(e, t = (e) => e.message) {
	let n = {}, r = [];
	for (let i of e.issues) i.path.length > 0 ? dt(n, i.path[0], () => []).push(t(i)) : r.push(t(i));
	return {
		formErrors: r,
		fieldErrors: n
	};
}
function pt(e, t = (e) => e.message) {
	let n = { _errors: [] }, r = (e, i = []) => {
		for (let a of e.issues) if (a.code === "invalid_union" && a.errors.length) a.errors.map((e) => r({ issues: e }, [...i, ...a.path]));
		else if (a.code === "invalid_key") r({ issues: a.issues }, [...i, ...a.path]);
		else if (a.code === "invalid_element") r({ issues: a.issues }, [...i, ...a.path]);
		else {
			let e = [...i, ...a.path];
			if (e.length === 0) n._errors.push(t(a));
			else {
				let r = n, i = 0;
				for (; i < e.length;) {
					let n = e[i], o = i === e.length - 1;
					if (n === "_errors") {
						o && r._errors.push(t(a)), i++;
						continue;
					}
					Object.prototype.hasOwnProperty.call(r, n) || Object.defineProperty(r, n, {
						value: { _errors: [] },
						enumerable: !0,
						writable: !0,
						configurable: !0
					});
					let s = r[n];
					o && s._errors.push(t(a)), r = s, i++;
				}
			}
		}
	};
	return r(e), n;
}
// node_modules/.pnpm/zod@4.6.7/node_modules/zod/v4/core/parse.js
function mt(e, t) {
	return {
		callee: t?.callee ?? e,
		Err: t?.Err
	};
}
var ht = (e) => {
	let t = (n, r, i, a) => {
		let o = i ? {
			...i,
			async: !1
		} : { async: !1 }, s = n._zod.run({
			value: r,
			issues: []
		}, o);
		if (s instanceof Promise) throw new A();
		if (s.issues.length) {
			let n = new ((a?.Err) ?? e)(s.issues.map((e) => w(e, o, M())));
			throw ge(n, a?.callee ?? t), n;
		}
		return s.value;
	};
	return t;
}, gt = (e) => {
	let t = async (n, r, i, a) => {
		let o = i ? {
			...i,
			async: !0
		} : { async: !0 }, s = n._zod.run({
			value: r,
			issues: []
		}, o);
		if (s instanceof Promise && (s = await s), s.issues.length) {
			let n = new ((a?.Err) ?? e)(s.issues.map((e) => w(e, o, M())));
			throw ge(n, a?.callee ?? t), n;
		}
		return s.value;
	};
	return t;
}, _t = (e) => (t, n, r) => {
	let i = r ? {
		...r,
		async: !1
	} : { async: !1 }, a = t._zod.run({
		value: n,
		issues: []
	}, i);
	if (a instanceof Promise) throw new A();
	return a.issues.length ? vt(e, a.issues, i) : {
		success: !0,
		data: a.value
	};
};
function vt(e, t, n) {
	let r;
	return {
		success: !1,
		get error() {
			return r || (r = new e(t.map((e) => w(e, n, M()))), t = void 0, n = void 0), r;
		},
		set error(e) {
			r = e, t = void 0, n = void 0;
		}
	};
}
var yt = (e) => async (t, n, r) => {
	let i = r ? {
		...r,
		async: !0
	} : { async: !0 }, a = t._zod.run({
		value: n,
		issues: []
	}, i);
	return a instanceof Promise && (a = await a), a.issues.length ? vt(e, a.issues, i) : {
		success: !0,
		data: a.value
	};
}, bt = /* @__PURE__ */ Symbol.for("zod.compile.invalid"), xt = /* @__PURE__ */ Symbol.for("zod.compile.fallback"), St = ((e, t, n) => {
	let r = e._zod.bag.validator;
	if (r !== void 0) {
		if (r(t) !== bt) return !0;
		if (r.definite === !0 && n === void 0) return !1;
	}
	return Ct(e, t, n);
});
function Ct(e, t, n) {
	let r = n ? {
		...n,
		async: !1,
		abortEarly: !0
	} : {
		async: !1,
		abortEarly: !0
	}, i = e._zod.bag.fallbackRun, a;
	if (i ? (r[xt] = !0, a = i({
		value: t,
		issues: []
	}, r)) : a = e._zod.run({
		value: t,
		issues: []
	}, r), a instanceof Promise) throw new A();
	return a.issues.length === 0;
}
var wt = async (e, t, n) => {
	let r = n ? {
		...n,
		async: !0,
		abortEarly: !0
	} : {
		async: !0,
		abortEarly: !0
	}, i = e._zod.run({
		value: t,
		issues: []
	}, r);
	return i instanceof Promise && (i = await i), i.issues.length === 0;
}, Tt = (e) => {
	let t = ht(e), n = (e, r, i, a) => {
		let o = i ? {
			...i,
			direction: "backward"
		} : { direction: "backward" };
		return t(e, r, o, mt(n, a));
	};
	return n;
}, Et = (e) => {
	let t = ht(e), n = (e, r, i, a) => t(e, r, i, mt(n, a));
	return n;
}, Dt = (e) => {
	let t = gt(e), n = async (e, r, i, a) => {
		let o = i ? {
			...i,
			direction: "backward"
		} : { direction: "backward" };
		return await t(e, r, o, mt(n, a));
	};
	return n;
}, Ot = (e) => {
	let t = gt(e), n = async (e, r, i, a) => await t(e, r, i, mt(n, a));
	return n;
}, kt = (e) => (t, n, r) => {
	let i = r ? {
		...r,
		direction: "backward"
	} : { direction: "backward" };
	return _t(e)(t, n, i);
}, At = (e) => (t, n, r) => _t(e)(t, n, r), jt = (e) => async (t, n, r) => {
	let i = r ? {
		...r,
		direction: "backward"
	} : { direction: "backward" };
	return yt(e)(t, n, i);
}, Mt = (e) => async (t, n, r) => yt(e)(t, n, r), Nt = /^[cC][0-9a-z]{6,}$/, Pt = /^[0-9a-z]+$/, Ft = /^[0-7][0-9A-HJKMNP-TV-Za-hjkmnp-tv-z]{25}$/, It = /^[0-9a-vA-V]{20}$/, Lt = /^[A-Za-z0-9]{27}$/, Rt = /^[a-zA-Z0-9_-]{21}$/;
function zt(e) {
	return RegExp(`^[a-zA-Z0-9_-]{${e}}$`);
}
var Bt = /^P(?:(\d+W)|(?!.*W)(?=\d|T\d)(\d+Y)?(\d+M)?(\d+D)?(T(?=\d)(\d+H)?(\d+M)?(\d+([.,]\d+)?S)?)?)$/, Vt = /^([0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12})$/, Ht = (e) => e ? RegExp(`^([0-9a-fA-F]{8}-[0-9a-fA-F]{4}-${e}[0-9a-fA-F]{3}-[89abAB][0-9a-fA-F]{3}-[0-9a-fA-F]{12})$`) : /^([0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[1-8][0-9a-fA-F]{3}-[89abAB][0-9a-fA-F]{3}-[0-9a-fA-F]{12}|00000000-0000-0000-0000-000000000000|ffffffff-ffff-ffff-ffff-ffffffffffff)$/, Ut = /^(?:[A-Za-z0-9_'+\-]+\.)*[A-Za-z0-9_'+\-]*[A-Za-z0-9_+-]@(?:[A-Za-z0-9][A-Za-z0-9\-]*\.)+[A-Za-z]{2,}$/, Wt = "^(?=[\\s\\S]*[\\p{Extended_Pictographic}\\p{Regional_Indicator}\\u20E3])[\\p{Extended_Pictographic}\\p{Emoji_Component}]+$";
function Gt() {
	return new RegExp(Wt, "u");
}
var Kt = /^(?:(?:25[0-5]|2[0-4][0-9]|1[0-9][0-9]|[1-9][0-9]|[0-9])\.){3}(?:25[0-5]|2[0-4][0-9]|1[0-9][0-9]|[1-9][0-9]|[0-9])$/, qt = /^(([0-9a-fA-F]{1,4}:){7}[0-9a-fA-F]{1,4}|([0-9a-fA-F]{1,4}:){1,7}:|([0-9a-fA-F]{1,4}:){1,6}:[0-9a-fA-F]{1,4}|([0-9a-fA-F]{1,4}:){1,5}(:[0-9a-fA-F]{1,4}){1,2}|([0-9a-fA-F]{1,4}:){1,4}(:[0-9a-fA-F]{1,4}){1,3}|([0-9a-fA-F]{1,4}:){1,3}(:[0-9a-fA-F]{1,4}){1,4}|([0-9a-fA-F]{1,4}:){1,2}(:[0-9a-fA-F]{1,4}){1,5}|[0-9a-fA-F]{1,4}:((:[0-9a-fA-F]{1,4}){1,6})|:((:[0-9a-fA-F]{1,4}){1,7}|:))$/, Jt = /^((25[0-5]|2[0-4][0-9]|1[0-9][0-9]|[1-9][0-9]|[0-9])\.){3}(25[0-5]|2[0-4][0-9]|1[0-9][0-9]|[1-9][0-9]|[0-9])\/([0-9]|[1-2][0-9]|3[0-2])$/, Yt = /^(([0-9a-fA-F]{1,4}:){7}[0-9a-fA-F]{1,4}|([0-9a-fA-F]{1,4}:){1,7}:|([0-9a-fA-F]{1,4}:){1,6}:[0-9a-fA-F]{1,4}|([0-9a-fA-F]{1,4}:){1,5}(:[0-9a-fA-F]{1,4}){1,2}|([0-9a-fA-F]{1,4}:){1,4}(:[0-9a-fA-F]{1,4}){1,3}|([0-9a-fA-F]{1,4}:){1,3}(:[0-9a-fA-F]{1,4}){1,4}|([0-9a-fA-F]{1,4}:){1,2}(:[0-9a-fA-F]{1,4}){1,5}|[0-9a-fA-F]{1,4}:((:[0-9a-fA-F]{1,4}){1,6})|:((:[0-9a-fA-F]{1,4}){1,7}|:))\/(12[0-8]|1[01][0-9]|[1-9]?[0-9])$/, Xt = /^$|^(?:[0-9a-zA-Z+/]{4})*(?:(?:[0-9a-zA-Z+/]{2}==)|(?:[0-9a-zA-Z+/]{3}=))?$/, Zt = /^(?:[A-Za-z0-9_-]{4})*(?:[A-Za-z0-9_-]{2,3})?$/, Qt = /^https?$/, $t = /^\+[1-9]\d{6,14}$/, en = "(?:(?:\\d\\d[2468][048]|\\d\\d[13579][26]|\\d\\d0[48]|[02468][048]00|[13579][26]00)-02-29|\\d{4}-(?:(?:0[13578]|1[02])-(?:0[1-9]|[12]\\d|3[01])|(?:0[469]|11)-(?:0[1-9]|[12]\\d|30)|(?:02)-(?:0[1-9]|1\\d|2[0-8])))";
function tn(e) {
	return RegExp(`^${e}$`);
}
var nn = /*@__PURE__*/ tn(en);
function rn(e) {
	let t = "(?:[01]\\d|2[0-3]):[0-5]\\d";
	return typeof e.precision == "number" ? e.precision === -1 ? `${t}` : e.precision === 0 ? `${t}:[0-5]\\d` : `${t}:[0-5]\\d\\.\\d{${e.precision}}` : e.seconds ? `${t}:[0-5]\\d(?:\\.\\d+)?` : `${t}(?::[0-5]\\d(?:\\.\\d+)?)?`;
}
function an(e) {
	return RegExp(`^${rn(e)}$`);
}
function on(e) {
	let t = ["Z"];
	e.offset && t.push("([+-](?:[01]\\d|2[0-3]):[0-5]\\d)");
	let n = `${rn({
		precision: e.precision,
		seconds: !0
	})}(?:${t.join("|")})`, r = e.local ? `${n}|${rn({ precision: e.precision })}` : n;
	return RegExp(`^${en}T(?:${r})$`);
}
var sn = /^[\s\S]{0,}$/, cn = /^[^A-Z]*$/, ln = /^[^a-z]*$/, N = /*@__PURE__*/ k("$ZodCheck", (e, t) => {
	var n;
	e._zod ??= {}, e._zod.def = t, (n = e._zod).onattach ?? (n.onattach = []);
}), un = (e) => {
	let t = e.value;
	return !ce(t) && t.length !== void 0;
}, dn = /*@__PURE__*/ k("$ZodCheckMaxLength", (e, t) => {
	var n;
	N.init(e, t), (n = e._zod.def).when ?? (n.when = un), e._zod.check = (n) => {
		let r = n.value, i = r.length;
		if ((typeof r == "string" && i > t.maximum ? Ve(r) : i) <= t.maximum) return;
		let a = He(r);
		n.issues.push({
			origin: a,
			code: "too_big",
			maximum: t.maximum,
			inclusive: !0,
			input: r,
			inst: e,
			continue: !t.abort
		});
	};
}), fn = /*@__PURE__*/ k("$ZodCheckMinLength", (e, t) => {
	var n;
	N.init(e, t), (n = e._zod.def).when ?? (n.when = un), e._zod.check = (n) => {
		let r = n.value, i = r.length;
		if ((typeof r == "string" && i >= t.minimum && i < t.minimum * 2 ? Ve(r) : i) >= t.minimum) return;
		let a = He(r);
		n.issues.push({
			origin: a,
			code: "too_small",
			minimum: t.minimum,
			inclusive: !0,
			input: r,
			inst: e,
			continue: !t.abort
		});
	};
}), pn = /*@__PURE__*/ k("$ZodCheckLengthEquals", (e, t) => {
	var n;
	N.init(e, t), (n = e._zod.def).when ?? (n.when = un), e._zod.check = (n) => {
		let r = n.value, i = r.length, a = typeof r == "string" && i >= t.length && i <= t.length * 2 ? Ve(r) : i;
		if (a === t.length) return;
		let o = He(r), s = a > t.length;
		n.issues.push({
			origin: o,
			...s ? {
				code: "too_big",
				maximum: t.length
			} : {
				code: "too_small",
				minimum: t.length
			},
			inclusive: !0,
			exact: !0,
			input: n.value,
			inst: e,
			continue: !t.abort
		});
	};
}), mn = /*@__PURE__*/ k("$ZodCheckStringFormat", (e, t) => {
	var n, r;
	N.init(e, t), t.pattern ? (n = e._zod).check ?? (n.check = (n) => {
		t.pattern.lastIndex = 0, t.pattern.test(n.value) || n.issues.push({
			origin: "string",
			code: "invalid_format",
			format: t.format,
			input: n.value,
			...t.pattern ? { pattern: t.pattern.toString() } : {},
			inst: e,
			continue: !t.abort
		});
	}) : (r = e._zod).check ?? (r.check = () => {});
}), hn = /*@__PURE__*/ k("$ZodCheckRegex", (e, t) => {
	mn.init(e, t), e._zod.check = (n) => {
		t.pattern.lastIndex = 0, t.pattern.test(n.value) || n.issues.push({
			origin: "string",
			code: "invalid_format",
			format: "regex",
			input: n.value,
			pattern: t.pattern.toString(),
			inst: e,
			continue: !t.abort
		});
	};
}), gn = /*@__PURE__*/ k("$ZodCheckLowerCase", (e, t) => {
	t.pattern ??= cn, mn.init(e, t);
}), _n = /*@__PURE__*/ k("$ZodCheckUpperCase", (e, t) => {
	t.pattern ??= ln, mn.init(e, t);
}), vn = /*@__PURE__*/ k("$ZodCheckIncludes", (e, t) => {
	N.init(e, t);
	let n = Se(t.includes);
	t.pattern = new RegExp(typeof t.position == "number" ? `^.{${t.position},}${n}` : n), e._zod.check = (n) => {
		n.value.includes(t.includes, t.position) || n.issues.push({
			origin: "string",
			code: "invalid_format",
			format: "includes",
			includes: t.includes,
			input: n.value,
			inst: e,
			continue: !t.abort
		});
	};
}), yn = /*@__PURE__*/ k("$ZodCheckStartsWith", (e, t) => {
	N.init(e, t);
	let n = RegExp(`^${Se(t.prefix)}.*`);
	t.pattern ??= n, e._zod.check = (n) => {
		n.value.startsWith(t.prefix) || n.issues.push({
			origin: "string",
			code: "invalid_format",
			format: "starts_with",
			prefix: t.prefix,
			input: n.value,
			inst: e,
			continue: !t.abort
		});
	};
}), bn = /*@__PURE__*/ k("$ZodCheckEndsWith", (e, t) => {
	N.init(e, t);
	let n = RegExp(`.*${Se(t.suffix)}$`);
	t.pattern ??= n, e._zod.check = (n) => {
		n.value.endsWith(t.suffix) || n.issues.push({
			origin: "string",
			code: "invalid_format",
			format: "ends_with",
			suffix: t.suffix,
			input: n.value,
			inst: e,
			continue: !t.abort
		});
	};
}), xn = /*@__PURE__*/ k("$ZodCheckOverwrite", (e, t) => {
	N.init(e, t), e._zod.check = (e) => {
		e.value = t.tx(e.value);
	};
}), Sn = class {
	constructor(e = [], t = {}) {
		this.content = [], this.indent = 0, this.args = e, this.closed = t;
	}
	indented(e) {
		this.indent += 1;
		try {
			e(this);
		} finally {
			--this.indent;
		}
	}
	write(e) {
		if (typeof e == "function") {
			e(this, { execution: "sync" }), e(this, { execution: "async" });
			return;
		}
		let t = e.split("\n").filter((e) => e), n = Math.min(...t.map((e) => e.length - e.trimStart().length)), r = t.map((e) => e.slice(n)).map((e) => " ".repeat(this.indent * 2) + e);
		for (let e of r) this.content.push(e);
	}
	compile() {
		let e = Function, t = this?.content ?? [""];
		return new e(...Object.keys(this.closed), `return function (${this.args.join(", ")}) {\n${t.join("\n")}\n};`)(...Object.values(this.closed));
	}
}, Cn = {
	major: 4,
	minor: 6,
	patch: 7
}, P = /*@__PURE__*/ k("$ZodType", (e, t) => {
	var n;
	e ??= {}, e._zod.def = t, e._zod.bag = e._zod.bag || {}, e._zod.version = Cn;
	let r = e._zod.def.checks, i = e._zod.traits.has("$ZodCheck") ? [e, ...r ?? []] : r?.length ? [...r] : [];
	for (let t of i) for (let n of t._zod.onattach) n(e);
	if (i.length === 0) (n = e._zod).deferred ?? (n.deferred = []), e._zod.deferred?.push(() => {
		e._zod.run = e._zod.parse;
	});
	else {
		let t = (t, n, r) => {
			if (t.memo) return t;
			let i = S(t), a;
			for (let o of n) {
				if (o._zod.def.when) {
					if (Ie(t) || !o._zod.def.when(t)) continue;
				} else if (i) continue;
				let n = t.issues.length, s = o._zod.check(t);
				if (s instanceof Promise && r?.async === !1) throw new A();
				if (a || s instanceof Promise) a = (a ?? Promise.resolve()).then(async () => {
					await s, t.issues.length !== n && (ze(t.issues, n, e), i ||= S(t, n));
				});
				else {
					if (t.issues.length === n) continue;
					ze(t.issues, n, e), i ||= S(t, n);
				}
			}
			return a ? a.then(() => t) : t;
		}, n = (n, r, a) => {
			if (S(n)) return n.aborted = !0, n;
			let o = t(r, i, a);
			if (o instanceof Promise) {
				if (a.async === !1) throw new A();
				return o.then((t) => e._zod.parse(t, a));
			}
			return e._zod.parse(o, a);
		};
		e._zod.run = (r, a) => {
			if (a.skipChecks) return e._zod.parse(r, a);
			if (a.direction === "backward") {
				let t = e._zod.parse({
					value: r.value,
					issues: []
				}, {
					...a,
					skipChecks: !0
				});
				return t instanceof Promise ? t.then((e) => n(e, r, a)) : n(t, r, a);
			}
			let o = e._zod.parse(r, a);
			if (o instanceof Promise) {
				if (a.async === !1) throw new A();
				return o.then((e) => t(e, i, a));
			}
			return t(o, i, a);
		};
	}
}, {
	get "~standard"() {
		return Ge(this, "~standard", En(this));
	},
	set "~standard"(e) {
		E(this, "~standard", e);
	}
}), wn = (e, t) => e.issues.length ? { issues: e.issues.map((e) => w(e, t, M())) } : { value: e.value };
async function Tn(e, t) {
	let n = { async: !0 };
	return wn(await e._zod.run({
		value: t,
		issues: []
	}, n), n);
}
function En(e) {
	return {
		validate: (t) => {
			let n = { async: !1 };
			try {
				let r = e._zod.run({
					value: t,
					issues: []
				}, n);
				if (!(r instanceof Promise)) return wn(r, n);
			} catch {}
			return Tn(e, t);
		},
		vendor: "zod",
		version: 1
	};
}
var Dn = /*@__PURE__*/ k("$ZodString", (e, t) => {
	P.init(e, t), e._zod.pattern = t.pattern ?? sn, e._zod.parse = (n, r) => {
		if (t.coerce) try {
			n.value = String(n.value);
		} catch {}
		return typeof n.value == "string" || n.issues.push({
			expected: "string",
			code: "invalid_type",
			input: n.value,
			inst: e
		}), n;
	};
}), F = /*@__PURE__*/ k("$ZodStringFormat", (e, t) => {
	mn.init(e, t), Dn.init(e, t);
}), On = /*@__PURE__*/ k("$ZodGUID", (e, t) => {
	t.pattern ??= Vt, F.init(e, t);
}), kn = /*@__PURE__*/ k("$ZodUUID", (e, t) => {
	if (t.version) {
		let e = {
			v1: 1,
			v2: 2,
			v3: 3,
			v4: 4,
			v5: 5,
			v6: 6,
			v7: 7,
			v8: 8
		}[t.version];
		if (e === void 0) throw Error(`Invalid UUID version: "${t.version}"`);
		t.pattern ??= Ht(e);
	} else t.pattern ??= Ht();
	F.init(e, t);
}), An = /*@__PURE__*/ k("$ZodEmail", (e, t) => {
	t.pattern ??= Ut, F.init(e, t);
});
function jn(e) {
	try {
		return typeof URL < "u" && typeof URL.canParse == "function" ? URL.canParse(e) : (new URL(e), !0);
	} catch {
		return !1;
	}
}
function Mn(e, t) {
	return !("normalize" in t) && !("hostname" in t) && !("protocol" in t) ? jn(e) || 2 : Nn(e, t);
}
function Nn(e, t) {
	if (!t.normalize && t.protocol?.source === Qt.source && !/^https?:\/\//i.test(e)) return 1;
	try {
		if (typeof URL < "u") {
			let t = URL;
			if (typeof t.parse == "function") return t.parse(e) ?? 2;
		}
		return new URL(e);
	} catch {
		return 2;
	}
}
var Pn = /[\t\n\r]/g;
function Fn(e) {
	return e.replace(Pn, "");
}
function In(e, t) {
	return t.lastIndex = 0, t.test(e.hostname);
}
function Ln(e, t) {
	return t.lastIndex = 0, t.test(e.protocol.endsWith(":") ? e.protocol.slice(0, -1) : e.protocol);
}
var Rn = /*@__PURE__*/ k("$ZodURL", (e, t) => {
	F.init(e, t), e._zod.check = (n) => {
		try {
			let r = n.value.trim(), i = Mn(r, t);
			if (i === 1) {
				n.issues.push({
					code: "invalid_format",
					format: "url",
					note: "Invalid URL format",
					input: n.value,
					inst: e,
					continue: !t.abort
				});
				return;
			}
			if (i === 2) {
				n.issues.push({
					code: "invalid_format",
					format: "url",
					input: n.value,
					inst: e,
					continue: !t.abort
				});
				return;
			}
			if (i === !0) {
				n.value = Fn(r);
				return;
			}
			t.hostname && !In(i, t.hostname) && n.issues.push({
				code: "invalid_format",
				format: "url",
				note: "Invalid hostname",
				pattern: t.hostname.source,
				input: n.value,
				inst: e,
				continue: !t.abort
			}), t.protocol && !Ln(i, t.protocol) && n.issues.push({
				code: "invalid_format",
				format: "url",
				note: "Invalid protocol",
				pattern: t.protocol.source,
				input: n.value,
				inst: e,
				continue: !t.abort
			}), n.value = t.normalize ? i.href : Fn(r);
			return;
		} catch {
			n.issues.push({
				code: "invalid_format",
				format: "url",
				input: n.value,
				inst: e,
				continue: !t.abort
			});
		}
	};
}), zn = /*@__PURE__*/ k("$ZodEmoji", (e, t) => {
	t.pattern ??= Gt(), F.init(e, t);
}), Bn = /*@__PURE__*/ k("$ZodNanoID", (e, t) => {
	if (t.length !== void 0 && (!Number.isInteger(t.length) || t.length < 1)) throw Error(`Invalid nanoid length: ${t.length}`);
	t.pattern ??= t.length === void 0 ? Rt : zt(t.length), F.init(e, t);
}), Vn = /*@__PURE__*/ k("$ZodCUID", (e, t) => {
	t.pattern ??= Nt, F.init(e, t);
}), Hn = /*@__PURE__*/ k("$ZodCUID2", (e, t) => {
	t.pattern ??= Pt, F.init(e, t);
}), Un = /*@__PURE__*/ k("$ZodULID", (e, t) => {
	t.pattern ??= Ft, F.init(e, t);
}), Wn = /*@__PURE__*/ k("$ZodXID", (e, t) => {
	t.pattern ??= It, F.init(e, t);
}), Gn = /*@__PURE__*/ k("$ZodKSUID", (e, t) => {
	t.pattern ??= Lt, F.init(e, t);
}), Kn = /*@__PURE__*/ k("$ZodISODateTime", (e, t) => {
	t.pattern ??= on(t), F.init(e, t);
}), qn = /*@__PURE__*/ k("$ZodISODate", (e, t) => {
	t.pattern ??= nn, F.init(e, t);
}), Jn = /*@__PURE__*/ k("$ZodISOTime", (e, t) => {
	t.pattern ??= an(t), F.init(e, t);
}), Yn = /*@__PURE__*/ k("$ZodISODuration", (e, t) => {
	t.pattern ??= Bt, F.init(e, t);
}), Xn = /*@__PURE__*/ k("$ZodIPv4", (e, t) => {
	t.pattern ??= Kt, F.init(e, t);
}), Zn = /^[0-9a-fA-F:.]+$/;
function Qn(e) {
	return Zn.test(e) ? jn(`http://[${e}]`) : !1;
}
var $n = /*@__PURE__*/ k("$ZodIPv6", (e, t) => {
	t.pattern ??= qt, F.init(e, t), e._zod.check = (n) => {
		Qn(n.value) || n.issues.push({
			code: "invalid_format",
			format: "ipv6",
			input: n.value,
			inst: e,
			continue: !t.abort
		});
	};
}), er = /*@__PURE__*/ k("$ZodCIDRv4", (e, t) => {
	t.pattern ??= Jt, F.init(e, t);
});
function tr(e) {
	let t = e.split("/");
	if (t.length !== 2) return !1;
	let [n, r] = t;
	if (!r) return !1;
	let i = Number(r);
	return `${i}` !== r || i < 0 || i > 128 ? !1 : Qn(n);
}
var nr = /*@__PURE__*/ k("$ZodCIDRv6", (e, t) => {
	t.pattern ??= Yt, F.init(e, t), e._zod.check = (n) => {
		tr(n.value) || n.issues.push({
			code: "invalid_format",
			format: "cidrv6",
			input: n.value,
			inst: e,
			continue: !t.abort
		});
	};
});
function rr(e) {
	if (e === "") return !0;
	if (/\s/.test(e) || e.length % 4 != 0) return !1;
	try {
		return atob(e), !0;
	} catch {
		return !1;
	}
}
var ir = /^[0-9a-zA-Z+/]*={0,2}$/, ar = /*@__PURE__*/ k("$ZodBase64", (e, t) => {
	t.pattern ??= ir, F.init(e, t), e._zod.check = (n) => {
		rr(n.value) || n.issues.push({
			code: "invalid_format",
			format: "base64",
			input: n.value,
			inst: e,
			continue: !t.abort
		});
	};
}), or = /^[A-Za-z0-9_-]*$/;
function sr(e) {
	if (!or.test(e)) return !1;
	let t = e.replace(/[-_]/g, (e) => e === "-" ? "+" : "/");
	return rr(t.padEnd(Math.ceil(t.length / 4) * 4, "="));
}
var cr = /*@__PURE__*/ k("$ZodBase64URL", (e, t) => {
	t.pattern ??= or, F.init(e, t), e._zod.check = (n) => {
		sr(n.value) || n.issues.push({
			code: "invalid_format",
			format: "base64url",
			input: n.value,
			inst: e,
			continue: !t.abort
		});
	};
}), lr = /*@__PURE__*/ k("$ZodE164", (e, t) => {
	t.pattern ??= $t, F.init(e, t);
});
function ur(e, t = null) {
	try {
		let n = e.split(".");
		if (n.length !== 3) return !1;
		let [r] = n;
		if (!r) return !1;
		let i = JSON.parse(atob(r));
		return !("typ" in i && i?.typ !== "JWT" || !i.alg || t && (!("alg" in i) || i.alg !== t));
	} catch {
		return !1;
	}
}
var dr = /*@__PURE__*/ k("$ZodJWT", (e, t) => {
	F.init(e, t), e._zod.check = (n) => {
		ur(n.value, t.alg) || n.issues.push({
			code: "invalid_format",
			format: "jwt",
			input: n.value,
			inst: e,
			continue: !t.abort
		});
	};
}), fr = /*@__PURE__*/ k("$ZodUnknown", (e, t) => {
	P.init(e, t), e._zod.parse = (e) => e;
}), pr = /*@__PURE__*/ k("$ZodNever", (e, t) => {
	P.init(e, t), e._zod.parse = (t, n) => (t.issues.push({
		expected: "never",
		code: "invalid_type",
		input: t.value,
		inst: e
	}), t);
});
function mr(e, t) {
	let n = Re(e._zod.def.checks);
	if (!n.length) return;
	let r = Math.min(...n.map((e) => e[0])), i = e._zod.parse;
	e._zod.parse = (n, a) => {
		let o = t(n.value);
		if (o > r && !a?.skipChecks && a?.direction !== "backward") {
			for (let [t, r] of Re(e._zod.def.checks)) if (o > t && r._zod.def.when(n)) {
				let t = n.issues.length;
				return r._zod.check(n), n.issues[t].continue = !1, ze(n.issues, t, e), n;
			}
		}
		return i(n, a);
	};
}
var hr = (e) => Array.isArray(e) ? e.length : -1;
function gr(e, t, n) {
	e.issues.length && t.issues.push(...Le(n, e.issues)), t.value[n] = e.value;
}
var _r = /*@__PURE__*/ k("$ZodArray", (e, t) => {
	P.init(e, t);
	let n = j.memoizer;
	n?.attach(e), e._zod.parse = (r, i) => {
		let a = r.value;
		if (!Array.isArray(a)) return r.issues.push({
			expected: "array",
			code: "invalid_type",
			input: a,
			inst: e
		}), r;
		r.value = n ? n.alloc(e, r, Array(a.length), i) : Array(a.length);
		let o = [], s = i?.abortEarly;
		for (let e = 0; e < a.length; e++) {
			let n = a[e], c = t.element._zod.run({
				value: n,
				issues: []
			}, i);
			if (c instanceof Promise) o.push(c.then((t) => gr(t, r, e)));
			else if (gr(c, r, e), s && c.issues.length !== 0 && S(c)) break;
		}
		return o.length ? Promise.all(o).then(() => r) : r;
	}, mr(e, hr);
});
function vr(e, t, n, r, i, a) {
	let o = n in r, s = a === "optional";
	if (o || !s || i !== "optional") {
		if (e.issues.length) {
			if (i !== void 0 && s && !o) return;
			t.issues.push(...Le(n, e.issues));
		}
		!o && i === void 0 ? e.issues.length || t.issues.push({
			code: "invalid_type",
			expected: "nonoptional",
			input: void 0,
			path: [n]
		}) : e.value === void 0 ? (o || i === "defaulted" && !s) && (t.value[n] = void 0) : t.value[n] = e.value;
	}
}
var yr = [];
function br(e) {
	let t = Object.keys(e.shape), n = Object.getOwnPropertySymbols(e.shape), r = n.length ? n : yr, i = r.length ? [...t, ...r] : t;
	for (let t of i) if (!e.shape?.[t]?._zod?.traits?.has("$ZodType")) throw Error(`Invalid element at key "${String(t)}": expected a Zod schema`);
	let a = we(e.shape);
	return {
		...e,
		allKeys: i,
		symbolKeys: r,
		keySet: new Set(t),
		numKeys: t.length,
		optionalKeys: new Set(a)
	};
}
function xr(e, t, n, r, i, a, o) {
	let s = [], c = i.keySet, l = i.catchall._zod, u = l.def.type, d = l.optin, f = l.optout, p = 0;
	for (let i in t) {
		if (o && n.issues.length !== p) {
			if (S(n, p)) break;
			p = n.issues.length;
		}
		if (c.has(i)) continue;
		if (i === "__proto__") {
			u === "never" && s.push(i);
			continue;
		}
		if (u === "never") {
			s.push(i);
			continue;
		}
		let a = l.run({
			value: t[i],
			issues: []
		}, r);
		a instanceof Promise ? e.push(a.then((e) => vr(e, n, i, t, d, f))) : vr(a, n, i, t, d, f);
	}
	return s.length && n.issues.push({
		code: "unrecognized_keys",
		keys: s,
		input: t,
		inst: a,
		continue: !0
	}), e.length ? Promise.all(e).then(() => n) : n;
}
var Sr = /*@__PURE__*/ k("$ZodObject", (e, t) => {
	P.init(e, t);
	let n = Object.getOwnPropertyDescriptor(t, "shape"), r = n?.get ? n.get.raw : t.shape ?? {};
	if (r) {
		let e = () => {
			let n = { ...r };
			return Object.defineProperty(t, "shape", { value: n }), e.raw = n, n;
		};
		e.raw = r, Object.defineProperty(t, "shape", { get: e });
	}
	let i = se(() => br(t));
	O(e, "propValues", (e) => {
		let t = e.def.shape, n = {};
		for (let e in t) {
			let r = t[e]._zod;
			if (r.values) {
				Object.prototype.hasOwnProperty.call(n, e) || g(n, e, /* @__PURE__ */ new Set());
				for (let t of r.values) n[e].add(t);
				r.optin !== void 0 && n[e].add(void 0);
			}
		}
		return n;
	});
	let a = _e, o = t.catchall, s, c = j.memoizer;
	c?.attach(e), e._zod.parse = (t, n) => {
		s ??= i.value;
		let r = t.value;
		if (!a(r)) return t.issues.push({
			expected: "object",
			code: "invalid_type",
			input: r,
			inst: e
		}), t;
		t.value = c ? c.alloc(e, t, {}, n) : {};
		let l = [], u = s.shape, d = n?.abortEarly, f = t.issues.length;
		for (let e of s.allKeys) {
			if (d && t.issues.length !== f) {
				if (S(t, f)) break;
				f = t.issues.length;
			}
			if (e === "__proto__") continue;
			let i = u[e], a = i._zod.optin, o = i._zod.optout, s = i._zod.run({
				value: r[e],
				issues: []
			}, n);
			s instanceof Promise ? l.push(s.then((n) => vr(n, t, e, r, a, o))) : vr(s, t, e, r, a, o);
		}
		return o ? xr(l, r, t, n, i.value, e, d === !0) : l.length ? Promise.all(l).then(() => t) : t;
	};
}), Cr = /*@__PURE__*/ k("$ZodObjectJIT", (e, t) => {
	Sr.init(e, t);
	let n = e._zod.parse, r = se(() => br(t)), i = j.memoizer, a = (t) => {
		let n = r.value, a = n.symbolKeys, o = new Sn(["payload", "ctx"], {
			shape: t,
			inst: e,
			memo: i,
			syms: a
		}), s = (e) => `shape[${e}]._zod.run({ value: input[${e}], issues: [] }, ctx)`, c = (e, t) => `
          let ${e}_ab = false;
          for (let i = 0; i < ${e}.issues.length; i++) {
            const iss = ${e}.issues[i];
            iss.path = iss.path ? [${t}, ...iss.path] : [${t}];
            payload.issues.push(iss);
            if (iss.continue !== true) ${e}_ab = true;
          }
          if (${e}_ab && ctx && ctx.abortEarly) {
            payload.value = newResult;
            return payload;
          }`;
		o.write("const input = payload.value;");
		let l = Object.create(null), u = 0;
		for (let e of n.allKeys) l[e] = `key_${u++}`;
		o.write(i ? "const newResult = memo.alloc(inst, payload, {}, ctx);" : "const newResult = {};");
		for (let e of n.allKeys) {
			if (e === "__proto__") continue;
			let n = l[e], r = typeof e == "symbol" ? `syms[${a.indexOf(e)}]` : me(e), i = `${r} in input`, u = t[e], d = u?._zod?.optin, f = d !== void 0, p = u?._zod?.optout === "optional";
			if (o.write(`const ${n} = ${s(r)};`), f && p) {
				let e = d === "optional" ? `${n}_present` : `${n}.value !== undefined || ${n}_present`;
				o.write(`
        const ${n}_present = ${i};
        if (!${n}.issues.length || ${n}_present) {
          if (${n}.issues.length) {${c(n, r)}
          }

          if (${e}) {
            newResult[${r}] = ${n}.value;
          }
        }

      `);
			} else f ? (o.write(`
        if (${n}.issues.length) {${c(n, r)}
        }
      `), d === "defaulted" ? o.write(`newResult[${r}] = ${n}.value;`) : o.write(`
        if (${n}.value !== undefined || ${i}) {
          newResult[${r}] = ${n}.value;
        }
      `)) : o.write(`
        const ${n}_present = ${i};
        if (${n}.issues.length) {${c(n, r)}
        }
        if (!${n}_present && !${n}.issues.length) {
          payload.issues.push({
            code: "invalid_type",
            expected: "nonoptional",
            input: undefined,
            path: [${r}]
          });
          if (ctx && ctx.abortEarly) {
            payload.value = newResult;
            return payload;
          }
        }

        if (${n}_present) {
          newResult[${r}] = ${n}.value;
        }

      `);
		}
		return o.write("payload.value = newResult;"), o.write("return payload;"), o.compile();
	}, o, s = _e, c = !j.jitless, l = c && ve.value, u = t.catchall, d;
	e._zod.parse = (i, f) => {
		d ??= r.value;
		let p = i.value;
		return s(p) ? c && l && f?.async === !1 && f.jitless !== !0 ? (o ||= a(t.shape), i = o(i, f), u ? xr([], p, i, f, d, e, f?.abortEarly === !0) : i) : n(i, f) : (i.issues.push({
			expected: "object",
			code: "invalid_type",
			input: p,
			inst: e
		}), i);
	};
});
function wr(e, t, n, r) {
	for (let n of e) if (n.issues.length === 0) return t.value = n.value, t;
	let i = e.filter((e) => !S(e));
	return i.length === 1 ? (t.value = i[0].value, i[0]) : (t.issues.push({
		code: "invalid_union",
		input: t.value,
		inst: n,
		errors: e.map((e) => e.issues.map((e) => w(e, r, M())))
	}), t);
}
var Tr = /*@__PURE__*/ k("$ZodUnion", (e, t) => {
	P.init(e, t), O(e, "optin", (e) => e.def.options.some((e) => e._zod.optin === "defaulted") ? "defaulted" : e.def.options.some((e) => e._zod.optin !== void 0) ? "optional" : void 0), O(e, "optout", (e) => e.def.options.some((e) => e._zod.optout === "optional") ? "optional" : void 0), O(e, "values", (e) => {
		if (e.def.options.every((e) => e._zod.values)) return new Set(e.def.options.flatMap((e) => Array.from(e._zod.values)));
	}), O(e, "pattern", (e) => {
		if (e.def.options.every((e) => e._zod.pattern)) {
			let t = e.def.options.map((e) => e._zod.pattern);
			return RegExp(`^(${t.map((e) => le(e.source)).join("|")})$`);
		}
	});
	let n = t.options.length === 1 ? t.options[0]._zod.run : null;
	e._zod.parse = (r, i) => {
		if (n) return n(r, i);
		let a = !1, o = [];
		for (let e of t.options) {
			let t = e._zod.run({
				value: r.value,
				issues: []
			}, i);
			if (t instanceof Promise) o.push(t), a = !0;
			else {
				if (t.issues.length === 0) return t;
				o.push(t);
			}
		}
		return a ? Promise.all(o).then((t) => wr(t, r, e, i)) : wr(o, r, e, i);
	};
}), Er = /*@__PURE__*/ k("$ZodIntersection", (e, t) => {
	P.init(e, t), e._zod.parse = (e, n) => {
		let r = e.value, i = t.left._zod.run({
			value: r,
			issues: []
		}, n), a = t.right._zod.run({
			value: r,
			issues: []
		}, n);
		return i instanceof Promise || a instanceof Promise ? Promise.all([i, a]).then(([t, n]) => Or(e, t, n)) : Or(e, i, a);
	};
});
function Dr(e, t) {
	if (e === t || e instanceof Date && t instanceof Date && +e == +t) return {
		valid: !0,
		data: e
	};
	if (ye(e) && ye(t)) {
		let n = Object.keys(t), r = Object.keys(e).filter((e) => n.indexOf(e) !== -1), i = {
			...e,
			...t
		};
		Object.prototype.hasOwnProperty.call(i, "__proto__") && delete i.__proto__;
		for (let n of r) {
			if (n === "__proto__") continue;
			let r = Dr(e[n], t[n]);
			if (!r.valid) return {
				valid: !1,
				mergeErrorPath: [n, ...r.mergeErrorPath]
			};
			i[n] = r.data;
		}
		return {
			valid: !0,
			data: i
		};
	}
	if (Array.isArray(e) && Array.isArray(t)) {
		if (e.length !== t.length) return {
			valid: !1,
			mergeErrorPath: []
		};
		let n = [];
		for (let r = 0; r < e.length; r++) {
			let i = Dr(e[r], t[r]);
			if (!i.valid) return {
				valid: !1,
				mergeErrorPath: [r, ...i.mergeErrorPath]
			};
			n.push(i.data);
		}
		return {
			valid: !0,
			data: n
		};
	}
	return {
		valid: !1,
		mergeErrorPath: []
	};
}
function Or(e, t, n) {
	let r = /* @__PURE__ */ new Map(), i, a = /* @__PURE__ */ new Map(), o = (e, t) => {
		let n;
		if (e.code === "unrecognized_keys" && !e.path?.length) i ??= e, n = e.keys;
		else if (e.code === "invalid_key" && e.origin === "record" && e.path?.length === 1) {
			let t = String(e.path[0]);
			a.has(t) || a.set(t, e), n = [t];
		} else return !1;
		for (let e of n) r.has(e) || r.set(e, {}), r.get(e)[t] = !0;
		return !0;
	};
	for (let n of t.issues) o(n, "l") || e.issues.push(n);
	for (let t of n.issues) o(t, "r") || e.issues.push(t);
	let s = [...r].filter(([, e]) => e.l && e.r).map(([e]) => e);
	if (s.length) {
		let t = i ? s.filter((e) => i.keys.includes(e)) : [];
		t.length && e.issues.push({
			...i,
			keys: t
		});
		for (let n of s) !t.includes(n) && a.has(n) && e.issues.push(a.get(n));
	}
	let c = Dr(t.value, n.value);
	if (!c.valid) {
		if (S(e)) return e;
		throw Error(`Unmergable intersection. Error path: ${JSON.stringify(c.mergeErrorPath)}`);
	}
	return e.value = c.data, e;
}
var kr = /*@__PURE__*/ k("$ZodEnum", (e, t) => {
	P.init(e, t);
	let n = re(t.entries), r = new Set(n);
	e._zod.values = r, O(e, "pattern", (e) => {
		let t = re(e.def.entries).filter((e) => xe.has(typeof e));
		return RegExp(t.length ? `^(${t.map((e) => Se(e.toString())).join("|")})$` : "^[^\\s\\S]$");
	}), e._zod.parse = (t, i) => {
		let a = t.value;
		return r.has(a) || t.issues.push({
			code: "invalid_value",
			values: n,
			input: a,
			inst: e
		}), t;
	};
}), Ar = /*@__PURE__*/ k("$ZodTransform", (e, t) => {
	P.init(e, t), e._zod.optin = "optional", j.memoizer?.guard(e), e._zod.parse = (n, r) => {
		if (r.direction === "backward") throw new it(e.constructor.name);
		let i = t.transform(n.value, n);
		if (r.async) return (i instanceof Promise ? i : Promise.resolve(i)).then((e) => (n.value = e, n));
		if (i instanceof Promise) throw new A();
		return n.value = i, n;
	};
});
function jr(e, t) {
	return e.value = t.issues.length ? void 0 : t.value, e;
}
var Mr = /*@__PURE__*/ k("$ZodOptional", (e, t) => {
	P.init(e, t), O(e, "optin", (e) => e.def.innerType._zod.optin === "defaulted" ? "defaulted" : "optional"), e._zod.optout = "optional", O(e, "values", (e) => {
		let t = e.def.innerType._zod.values;
		return t ? /* @__PURE__ */ new Set([...t, void 0]) : void 0;
	}), O(e, "pattern", (e) => {
		let t = e.def.innerType._zod.pattern;
		return t ? RegExp(`^(${le(t.source)})?$`) : void 0;
	}), e._zod.parse = (e, n) => {
		if (e.value === void 0) {
			if (t.innerType._zod.optin !== "defaulted") return e;
			let r = t.innerType._zod.run({
				value: e.value,
				issues: []
			}, n);
			return r instanceof Promise ? r.then((t) => jr(e, t)) : jr(e, r);
		}
		return t.innerType._zod.run(e, n);
	};
}), Nr = /*@__PURE__*/ k("$ZodExactOptional", (e, t) => {
	Mr.init(e, t), O(e, "values", (e) => e.def.innerType._zod.values), O(e, "pattern", (e) => e.def.innerType._zod.pattern), e._zod.parse = (e, n) => t.innerType._zod.run(e, n);
}), Pr = /*@__PURE__*/ k("$ZodNullable", (e, t) => {
	P.init(e, t), O(e, "optin", (e) => e.def.innerType._zod.optin), O(e, "optout", (e) => e.def.innerType._zod.optout), O(e, "pattern", (e) => {
		let t = e.def.innerType._zod.pattern;
		return t ? RegExp(`^(${le(t.source)}|null)$`) : void 0;
	}), O(e, "values", (e) => e.def.innerType._zod.values ? /* @__PURE__ */ new Set([...e.def.innerType._zod.values, null]) : void 0), e._zod.parse = (e, n) => e.value === null ? e : t.innerType._zod.run(e, n);
}), Fr = /*@__PURE__*/ k("$ZodDefault", (e, t) => {
	P.init(e, t), e._zod.optin = "defaulted", O(e, "values", (e) => e.def.innerType._zod.values), e._zod.parse = (e, n) => {
		if (n.direction === "backward") return t.innerType._zod.run(e, n);
		if (e.value === void 0) return e.value = t.defaultValue, e;
		let r = t.innerType._zod.run(e, n);
		return r instanceof Promise ? r.then((e) => Ir(e, t)) : Ir(r, t);
	};
});
function Ir(e, t) {
	return e.value === void 0 && (e.value = t.defaultValue), e;
}
var Lr = /*@__PURE__*/ k("$ZodPrefault", (e, t) => {
	P.init(e, t), e._zod.optin = "defaulted", O(e, "values", (e) => e.def.innerType._zod.values), e._zod.parse = (e, n) => (n.direction === "backward" || e.value === void 0 && (e.value = t.defaultValue), t.innerType._zod.run(e, n));
}), Rr = /*@__PURE__*/ k("$ZodNonOptional", (e, t) => {
	P.init(e, t), O(e, "values", (e) => {
		let t = e.def.innerType._zod.values;
		return t ? new Set([...t].filter((e) => e !== void 0)) : void 0;
	}), e._zod.parse = (n, r) => {
		let i = t.innerType._zod.run(n, r);
		return i instanceof Promise ? i.then((t) => zr(t, e)) : zr(i, e);
	};
});
function zr(e, t) {
	return !e.issues.length && e.value === void 0 && e.issues.push({
		code: "invalid_type",
		expected: "nonoptional",
		input: e.value,
		inst: t
	}), e;
}
function Br(e, t, n, r) {
	return t.issues.length ? (e.value = n.catchValue({
		...t,
		value: e.value,
		error: { issues: t.issues.map((e) => w(e, r, M())) },
		input: e.value
	}), e) : (e.value = t.value, t.memo && (e.memo = !0), e);
}
var Vr = /*@__PURE__*/ k("$ZodCatch", (e, t) => {
	P.init(e, t), O(e, "optin", (e) => e.def.innerType._zod.optin === "defaulted" ? "defaulted" : "optional"), O(e, "optout", (e) => e.def.innerType._zod.optout), O(e, "values", (e) => e.def.innerType._zod.values), e._zod.parse = (e, n) => {
		if (n.direction === "backward") return t.innerType._zod.run(e, n);
		let r = t.innerType._zod.run({
			value: e.value,
			issues: []
		}, n);
		return r instanceof Promise ? r.then((r) => Br(e, r, t, n)) : Br(e, r, t, n);
	};
}), Hr = /*@__PURE__*/ k("$ZodPipe", (e, t) => {
	P.init(e, t), O(e, "values", (e) => e.def.in._zod.values), O(e, "optin", (e) => e.def.in._zod.optin), O(e, "optout", (e) => e.def.out._zod.optout), O(e, "propValues", (e) => e.def.in._zod.propValues), e._zod.parse = (e, n) => {
		if (n.direction === "backward") {
			let r = t.out._zod.run(e, n);
			return r instanceof Promise ? r.then((e) => Ur(e, t.in, n)) : Ur(r, t.in, n);
		}
		let r = t.in._zod.run(e, n);
		return r instanceof Promise ? r.then((e) => Ur(e, t.out, n)) : Ur(r, t.out, n);
	};
});
function Ur(e, t, n) {
	return e.issues.some((e) => e.code !== "unrecognized_keys") ? (e.aborted = !0, e) : t._zod.run({
		value: e.value,
		issues: e.issues
	}, n);
}
var Wr = /*@__PURE__*/ k("$ZodReadonly", (e, t) => {
	P.init(e, t), O(e, "propValues", (e) => e.def.innerType._zod.propValues), O(e, "values", (e) => e.def.innerType._zod.values), O(e, "optin", (e) => e.def.innerType?._zod?.optin), O(e, "optout", (e) => e.def.innerType?._zod?.optout), e._zod.parse = (e, n) => {
		if (n.direction === "backward") return t.innerType._zod.run(e, n);
		let r = t.innerType._zod.run(e, n);
		return r instanceof Promise ? r.then(Gr) : Gr(r);
	};
});
function Gr(e) {
	return e.memo || (e.value = Object.freeze(e.value)), e;
}
var Kr = /*@__PURE__*/ k("$ZodCustom", (e, t) => {
	N.init(e, t), P.init(e, t), e._zod.parse = (e, t) => e, e._zod.check = (n) => {
		let r = n.value, i = t.fn(r);
		if (i instanceof Promise) return i.then((t) => qr(t, n, r, e));
		qr(i, n, r, e);
	};
});
function qr(e, t, n, r) {
	if (!e) {
		let e = {
			code: "custom",
			input: n,
			inst: r,
			path: [...r._zod.def.path ?? []],
			continue: !r._zod.def.abort
		};
		r._zod.def.params && (e.params = r._zod.def.params), t.issues.push(T(e));
	}
}
// node_modules/.pnpm/zod@4.6.7/node_modules/zod/v4/core/memoizer.js
var Jr = class extends Error {
	constructor() {
		super("Cannot parse a reference cycle that closes through a transform"), this.name = "ZodCyclicError";
	}
}, Yr = "~memo", Xr = [];
function Zr(e) {
	return typeof e == "object" && !!e;
}
function Qr(e) {
	return e.map((e) => e.path ? {
		...e,
		path: e.path.slice()
	} : { ...e });
}
var $r = /*@__PURE__*/ new WeakMap(), I = 0, ei = 1, L = 2;
function ti(e, t, n) {
	let r = $r.get(e);
	if (r !== void 0) return r ? L : I;
	if (t.has(e)) return L;
	t.add(e);
	let i = I, a = (e) => {
		if (i !== L && e?._zod) {
			let r = ti(e, t, n);
			r > i && (i = r);
		}
	}, o = (e, r) => {
		let i = I;
		for (let a of Reflect.ownKeys(e)) {
			let o = Object.getOwnPropertyDescriptor(e, a);
			if (r && !o.enumerable) continue;
			let s = o.get ? ei : o.value?._zod ? ti(o.value, t, n) : I;
			s > i && (i = s);
		}
		return i;
	}, s = (e) => {
		e > i && (i = e);
	}, c = e._zod.def;
	switch (c.type) {
		case "object": {
			let e = ue(c);
			s(e ? o(e, !0) : ei), a(c.catchall);
			break;
		}
		case "array":
			a(c.element);
			break;
		case "tuple":
			for (let e of c.items) a(e);
			a(c.rest);
			break;
		case "record":
		case "map":
			a(c.keyType), a(c.valueType);
			break;
		case "set":
			a(c.valueType);
			break;
		case "union":
			for (let e of c.options) a(e);
			break;
		case "intersection":
			a(c.left), a(c.right);
			break;
		case "optional":
		case "nullable":
		case "default":
		case "prefault":
		case "catch":
		case "readonly":
		case "nonoptional":
		case "promise":
		case "success":
			a(c.innerType);
			break;
		case "pipe":
			a(c.in), a(c.out);
			break;
		case "function":
			a(c.input), a(c.output);
			break;
		case "lazy": {
			let r = c._cachedInner ?? (n ? e._zod.innerType : void 0);
			s(r ? ti(r, t, !1) : ei);
			break;
		}
		case "template_literal":
		case "string":
		case "number":
		case "int":
		case "boolean":
		case "bigint":
		case "symbol":
		case "undefined":
		case "null":
		case "void":
		case "never":
		case "any":
		case "unknown":
		case "date":
		case "nan":
		case "enum":
		case "literal":
		case "file":
		case "transform":
		case "custom": break;
		default: for (let e in c) {
			let t = Object.getOwnPropertyDescriptor(c, e);
			if (!t || t.get) continue;
			let n = t.value;
			if (n && typeof n == "object") {
				if (n._zod) a(n);
				else if (Array.isArray(n)) for (let e of n) a(e);
			}
		}
	}
	return t.delete(e), ni(e, i);
}
function ni(e, t) {
	return t !== ei && $r.set(e, t === L), t;
}
function ri(e, t) {
	let n = e.buckets.get(t);
	return n || (n = /* @__PURE__ */ new WeakMap(), e.buckets.set(t, n)), n;
}
var ii, ai = [], oi = {
	alloc(e, t, n) {
		let r = ii;
		if (!r) return n;
		ii = void 0;
		let i = {
			value: n,
			issues: null
		};
		return r.set(t.value, i), ai.push(i), n;
	},
	guard(e) {
		var t;
		(t = e._zod).deferred ?? (t.deferred = []), e._zod.deferred.push(() => {
			let t = e._zod.parse, n = (e, n) => {
				if (n.direction !== "backward" && ci(n, e.value)) throw new Jr();
				return t(e, n);
			};
			e._zod.parse = n, e._zod.run === t && (e._zod.run = n);
		});
	},
	attach(e) {
		var t;
		let n, r = !1, i, a;
		(t = e._zod).deferred ?? (t.deferred = []), e._zod.deferred.push(() => {
			let t = e._zod.parse, o = (s, c) => {
				if (n === void 0) {
					let i = ti(e, /* @__PURE__ */ new Set(), !1);
					if (i === I) return e._zod.parse = t, e._zod.run === o && (e._zod.run = t), t(s, c);
					i === L || r ? n = !0 : r = !0;
				}
				let l = s.value;
				if (!Zr(l)) return t(s, c);
				let u = c[Yr];
				u || (u = {
					buckets: /* @__PURE__ */ new WeakMap(),
					backEdges: void 0
				}, c[Yr] = u);
				let d;
				i === c ? d = a : (d = ri(u, e), i = c, a = d);
				let f = d.get(l);
				if (f) return s.value = f.value, f.issues ? f.issues.length && s.issues.push(...Qr(f.issues)) : (s.memo = !0, u.backEdges ?? (u.backEdges = /* @__PURE__ */ new WeakSet()), u.backEdges.add(f.value)), s;
				ii = d;
				let p = ai.length, m = t(s, c);
				ii = void 0;
				let h = ai.length > p ? ai.pop() : void 0;
				return m instanceof Promise ? m.then((e) => (h && (h.issues = e.issues.length ? Qr(e.issues) : Xr), e)) : (h && (h.issues = m.issues.length ? Qr(m.issues) : Xr), m);
			};
			e._zod.parse = o, e._zod.run === t && (e._zod.run = o);
		});
	}
};
function si() {
	return oi;
}
function ci(e, t) {
	let n = e[Yr]?.backEdges;
	return n !== void 0 && Zr(t) && n.has(t);
}
// node_modules/.pnpm/zod@4.6.7/node_modules/zod/v4/locales/en.js
var li = () => {
	let e = {
		string: {
			unit: "characters",
			verb: "to have"
		},
		file: {
			unit: "bytes",
			verb: "to have"
		},
		array: {
			unit: "items",
			verb: "to have"
		},
		set: {
			unit: "items",
			verb: "to have"
		},
		map: {
			unit: "entries",
			verb: "to have"
		}
	};
	function t(t) {
		return e[t] ?? null;
	}
	let n = {
		regex: "input",
		email: "email address",
		url: "URL",
		emoji: "emoji",
		uuid: "UUID",
		uuidv4: "UUIDv4",
		uuidv6: "UUIDv6",
		nanoid: "nanoid",
		guid: "GUID",
		cuid: "cuid",
		cuid2: "cuid2",
		ulid: "ULID",
		xid: "XID",
		ksuid: "KSUID",
		datetime: "ISO datetime",
		date: "ISO date",
		time: "ISO time",
		duration: "ISO duration",
		ipv4: "IPv4 address",
		ipv6: "IPv6 address",
		mac: "MAC address",
		cidrv4: "IPv4 range",
		cidrv6: "IPv6 range",
		base64: "base64-encoded string",
		base64url: "base64url-encoded string",
		json_string: "JSON string",
		e164: "E.164 number",
		currency_code: "currency code",
		credit_card: "credit card number",
		iban: "IBAN",
		jwt: "JWT",
		template_literal: "input"
	}, r = { nan: "NaN" };
	function i(e, t) {
		return e === "number" && typeof t == "number" && !Number.isFinite(t) ? String(t) : r[e] ?? e;
	}
	return (e) => {
		switch (e.code) {
			case "invalid_type": return `Invalid input: expected ${i(e.expected)}, received ${i(Ue(e.input), e.input)}`;
			case "invalid_value": return e.values.length === 1 ? `Invalid input: expected ${Ce(e.values[0])}` : `Invalid option: expected one of ${ie(e.values, "|")}`;
			case "too_big": {
				let n = e.exact ? "exactly " : e.inclusive ? "<=" : "<", r = t(e.origin);
				return r ? `Too big: expected ${e.origin ?? "value"} to have ${n}${e.maximum.toString()} ${r.unit ?? "elements"}` : `Too big: expected ${e.origin ?? "value"} to be ${n}${e.maximum.toString()}`;
			}
			case "too_small": {
				let n = e.exact ? "exactly " : e.inclusive ? ">=" : ">", r = t(e.origin);
				return r ? `Too small: expected ${e.origin} to have ${n}${e.minimum.toString()} ${r.unit}` : `Too small: expected ${e.origin} to be ${n}${e.minimum.toString()}`;
			}
			case "invalid_format": {
				let t = e;
				return t.format === "starts_with" ? `Invalid string: must start with "${t.prefix}"` : t.format === "ends_with" ? `Invalid string: must end with "${t.suffix}"` : t.format === "includes" ? `Invalid string: must include "${t.includes}"` : t.format === "regex" ? `Invalid string: must match pattern ${t.pattern}` : `Invalid ${n[t.format] ?? e.format}`;
			}
			case "not_multiple_of": return `Invalid number: must be a multiple of ${e.divisor}`;
			case "unrecognized_keys": return `Unrecognized key${e.keys.length > 1 ? "s" : ""}: ${ie(e.keys, ", ")}`;
			case "invalid_key": return `Invalid key in ${e.origin}`;
			case "invalid_union": return e.options && Array.isArray(e.options) && e.options.length > 0 ? `Invalid discriminator value. Expected ${e.options.map((e) => `'${e}'`).join(" | ")}` : e.inclusive === !1 ? "Invalid input: more than one option matched" : "Invalid input";
			case "invalid_element": return `Invalid value in ${e.origin}`;
			default: return "Invalid input";
		}
	};
};
function ui() {
	return { localeError: li() };
}
// node_modules/.pnpm/zod@4.6.7/node_modules/zod/v4/core/registries.js
var di, fi = class {
	constructor() {
		this._map = /* @__PURE__ */ new WeakMap(), this._idmap = /* @__PURE__ */ new Map();
	}
	add(e, ...t) {
		let n = t[0];
		return this._map.set(e, n), n && typeof n == "object" && "id" in n && this._idmap.set(n.id, e), this;
	}
	clear() {
		return this._map = /* @__PURE__ */ new WeakMap(), this._idmap = /* @__PURE__ */ new Map(), this;
	}
	remove(e) {
		let t = this._map.get(e);
		return t && typeof t == "object" && "id" in t && this._idmap.delete(t.id), this._map.delete(e), this;
	}
	get(e) {
		let t = e._zod.parent;
		if (t) {
			let n = { ...this.get(t) ?? {} };
			delete n.id;
			let r = {
				...n,
				...this._map.get(e)
			};
			return Object.keys(r).length ? r : void 0;
		}
		return this._map.get(e);
	}
	has(e) {
		return this._map.has(e);
	}
};
function pi() {
	return new fi();
}
(di = globalThis).__zod_globalRegistry ?? (di.__zod_globalRegistry = pi());
var R = globalThis.__zod_globalRegistry;
// node_modules/.pnpm/zod@4.6.7/node_modules/zod/v4/core/api.js
function mi(e) {
	return e.checks &&= [...e.checks], e;
}
// @__NO_SIDE_EFFECTS__
function hi(e, t) {
	return new e(mi({
		type: "string",
		...x(t)
	}));
}
// @__NO_SIDE_EFFECTS__
function gi(e, t) {
	return new e({
		type: "string",
		format: "email",
		check: "string_format",
		abort: !1,
		...x(t)
	});
}
// @__NO_SIDE_EFFECTS__
function _i(e, t) {
	return new e({
		type: "string",
		format: "guid",
		check: "string_format",
		abort: !1,
		...x(t)
	});
}
// @__NO_SIDE_EFFECTS__
function vi(e, t) {
	return new e({
		type: "string",
		format: "uuid",
		check: "string_format",
		abort: !1,
		...x(t)
	});
}
// @__NO_SIDE_EFFECTS__
function yi(e, t) {
	return new e({
		type: "string",
		format: "uuid",
		check: "string_format",
		abort: !1,
		version: "v4",
		...x(t)
	});
}
// @__NO_SIDE_EFFECTS__
function bi(e, t) {
	return new e({
		type: "string",
		format: "uuid",
		check: "string_format",
		abort: !1,
		version: "v6",
		...x(t)
	});
}
// @__NO_SIDE_EFFECTS__
function xi(e, t) {
	return new e({
		type: "string",
		format: "uuid",
		check: "string_format",
		abort: !1,
		version: "v7",
		...x(t)
	});
}
// @__NO_SIDE_EFFECTS__
function Si(e, t) {
	return new e({
		type: "string",
		format: "url",
		check: "string_format",
		abort: !1,
		...x(t)
	});
}
// @__NO_SIDE_EFFECTS__
function Ci(e, t) {
	return new e({
		type: "string",
		format: "emoji",
		check: "string_format",
		abort: !1,
		...x(t)
	});
}
// @__NO_SIDE_EFFECTS__
function wi(e, t) {
	return new e({
		type: "string",
		format: "nanoid",
		check: "string_format",
		abort: !1,
		...x(t)
	});
}
// @__NO_SIDE_EFFECTS__
function Ti(e, t) {
	return new e({
		type: "string",
		format: "cuid",
		check: "string_format",
		abort: !1,
		...x(t)
	});
}
// @__NO_SIDE_EFFECTS__
function Ei(e, t) {
	return new e({
		type: "string",
		format: "cuid2",
		check: "string_format",
		abort: !1,
		...x(t)
	});
}
// @__NO_SIDE_EFFECTS__
function Di(e, t) {
	return new e({
		type: "string",
		format: "ulid",
		check: "string_format",
		abort: !1,
		...x(t)
	});
}
// @__NO_SIDE_EFFECTS__
function Oi(e, t) {
	return new e({
		type: "string",
		format: "xid",
		check: "string_format",
		abort: !1,
		...x(t)
	});
}
// @__NO_SIDE_EFFECTS__
function ki(e, t) {
	return new e({
		type: "string",
		format: "ksuid",
		check: "string_format",
		abort: !1,
		...x(t)
	});
}
// @__NO_SIDE_EFFECTS__
function Ai(e, t) {
	return new e({
		type: "string",
		format: "ipv4",
		check: "string_format",
		abort: !1,
		...x(t)
	});
}
// @__NO_SIDE_EFFECTS__
function ji(e, t) {
	return new e({
		type: "string",
		format: "ipv6",
		check: "string_format",
		abort: !1,
		...x(t)
	});
}
// @__NO_SIDE_EFFECTS__
function Mi(e, t) {
	return new e({
		type: "string",
		format: "cidrv4",
		check: "string_format",
		abort: !1,
		...x(t)
	});
}
// @__NO_SIDE_EFFECTS__
function Ni(e, t) {
	return new e({
		type: "string",
		format: "cidrv6",
		check: "string_format",
		abort: !1,
		...x(t)
	});
}
// @__NO_SIDE_EFFECTS__
function Pi(e, t) {
	return new e({
		type: "string",
		format: "base64",
		check: "string_format",
		abort: !1,
		...x(t)
	});
}
// @__NO_SIDE_EFFECTS__
function Fi(e, t) {
	return new e({
		type: "string",
		format: "base64url",
		check: "string_format",
		abort: !1,
		...x(t)
	});
}
// @__NO_SIDE_EFFECTS__
function Ii(e, t) {
	return new e({
		type: "string",
		format: "e164",
		check: "string_format",
		abort: !1,
		...x(t)
	});
}
// @__NO_SIDE_EFFECTS__
function Li(e, t) {
	return new e({
		type: "string",
		format: "jwt",
		check: "string_format",
		abort: !1,
		...x(t)
	});
}
// @__NO_SIDE_EFFECTS__
function Ri(e, t) {
	return new e({
		type: "string",
		format: "datetime",
		check: "string_format",
		offset: !1,
		local: !1,
		precision: null,
		...x(t)
	});
}
// @__NO_SIDE_EFFECTS__
function zi(e, t) {
	return new e({
		type: "string",
		format: "date",
		check: "string_format",
		...x(t)
	});
}
// @__NO_SIDE_EFFECTS__
function Bi(e, t) {
	return new e({
		type: "string",
		format: "time",
		check: "string_format",
		precision: null,
		...x(t)
	});
}
// @__NO_SIDE_EFFECTS__
function Vi(e, t) {
	return new e({
		type: "string",
		format: "duration",
		check: "string_format",
		...x(t)
	});
}
// @__NO_SIDE_EFFECTS__
function Hi(e) {
	return new e({ type: "unknown" });
}
// @__NO_SIDE_EFFECTS__
function Ui(e, t) {
	return new e({
		type: "never",
		...x(t)
	});
}
// @__NO_SIDE_EFFECTS__
function Wi(e, t) {
	return new dn({
		check: "max_length",
		...x(t),
		maximum: e
	});
}
// @__NO_SIDE_EFFECTS__
function Gi(e, t) {
	return new fn({
		check: "min_length",
		...x(t),
		minimum: e
	});
}
// @__NO_SIDE_EFFECTS__
function Ki(e, t) {
	return new pn({
		check: "length_equals",
		...x(t),
		length: e
	});
}
// @__NO_SIDE_EFFECTS__
function qi(e, t) {
	return new hn({
		check: "string_format",
		format: "regex",
		...x(t),
		pattern: e
	});
}
// @__NO_SIDE_EFFECTS__
function Ji(e) {
	return new gn({
		check: "string_format",
		format: "lowercase",
		...x(e)
	});
}
// @__NO_SIDE_EFFECTS__
function Yi(e) {
	return new _n({
		check: "string_format",
		format: "uppercase",
		...x(e)
	});
}
// @__NO_SIDE_EFFECTS__
function Xi(e, t) {
	return new vn({
		check: "string_format",
		format: "includes",
		...x(t),
		includes: e
	});
}
// @__NO_SIDE_EFFECTS__
function Zi(e, t) {
	return new yn({
		check: "string_format",
		format: "starts_with",
		...x(t),
		prefix: e
	});
}
// @__NO_SIDE_EFFECTS__
function Qi(e, t) {
	return new bn({
		check: "string_format",
		format: "ends_with",
		...x(t),
		suffix: e
	});
}
// @__NO_SIDE_EFFECTS__
function z(e) {
	return new xn({
		check: "overwrite",
		tx: e
	});
}
// @__NO_SIDE_EFFECTS__
function $i(e) {
	return /* @__PURE__ */ z((t) => t.normalize(e));
}
// @__NO_SIDE_EFFECTS__
function ea() {
	return /* @__PURE__ */ z((e) => e.trim());
}
// @__NO_SIDE_EFFECTS__
function ta() {
	return /* @__PURE__ */ z((e) => e.toLowerCase());
}
// @__NO_SIDE_EFFECTS__
function na() {
	return /* @__PURE__ */ z((e) => e.toUpperCase());
}
// @__NO_SIDE_EFFECTS__
function ra() {
	return /* @__PURE__ */ z((e) => he(e));
}
// @__NO_SIDE_EFFECTS__
function ia(e, t, n) {
	return new e({
		type: "array",
		element: t,
		...x(n)
	});
}
// @__NO_SIDE_EFFECTS__
function aa(e, t, n) {
	return new e({
		type: "custom",
		check: "custom",
		fn: t,
		...x(n)
	});
}
// @__NO_SIDE_EFFECTS__
function oa(e, t) {
	let n = /* @__PURE__ */ sa((t) => (t.addIssue = (e) => {
		if (typeof e == "string") t.issues.push(T(e, t.value, n._zod.def));
		else {
			let r = e;
			r.fatal && (r.continue = !1), r.code ??= "custom", "input" in r || (r.input = t.value), r.inst ??= n, r.continue ??= !n._zod.def.abort, t.issues.push(T(r));
		}
	}, e(t.value, t)), t);
	return n;
}
// @__NO_SIDE_EFFECTS__
function sa(e, t) {
	let n = new N({
		check: "custom",
		...x(t)
	});
	return n._zod.check = e, n;
}
// node_modules/.pnpm/zod@4.6.7/node_modules/zod/v4/core/to-json-schema.js
function B(e, ...t) {
	for (let n of t) for (let t of Reflect.ownKeys(n)) Object.prototype.propertyIsEnumerable.call(n, t) && g(e, t, n[t]);
	return e;
}
function ca(e) {
	let t = e?.target ?? "draft-2020-12";
	return t === "draft-4" && (t = "draft-04"), t === "draft-7" && (t = "draft-07"), {
		processors: e.processors ?? {},
		metadataRegistry: e?.metadata ?? R,
		target: t,
		unrepresentable: e?.unrepresentable ?? "throw",
		override: e?.override ?? (() => {}),
		io: e?.io ?? "output",
		counter: 0,
		seen: /* @__PURE__ */ new Map(),
		sharedDefsExtractedFor: void 0,
		sharedEmitDoneFor: void 0,
		cycles: e?.cycles ?? "ref",
		reused: e?.reused ?? "inline",
		intersections: [],
		deferred: [],
		external: e?.external ?? void 0
	};
}
function la(e, t, n, r, i) {
	let a = typeof t.unrepresentable == "function" ? t.unrepresentable({
		zodSchema: e,
		path: r.path,
		message: i
	}) : t.unrepresentable;
	if (a === "any") return !1;
	if (a === void 0 || a === "throw") throw Error(i);
	return Object.assign(n, a), !0;
}
function V(e, t, n = {
	path: [],
	schemaPath: []
}) {
	var r;
	let i = e._zod.def, a = t.seen.get(e);
	if (a) return a.count++, n.schemaPath.includes(e) && (a.cycle = n.path), a.schema;
	let o = {
		schema: {},
		count: 1,
		cycle: void 0,
		path: n.path
	};
	t.seen.set(e, o), t.sharedDefsExtractedFor = void 0, t.sharedEmitDoneFor = void 0;
	let s = e._zod.toJSONSchema?.();
	if (s) o.schema = s;
	else {
		let r = {
			...n,
			schemaPath: [...n.schemaPath, e],
			path: n.path
		};
		if (e._zod.processJSONSchema) e._zod.processJSONSchema(t, o.schema, r);
		else {
			let n = o.schema, a = t.processors[i.type];
			if (!a) throw Error(`[toJSONSchema]: Non-representable type encountered: ${i.type}`);
			a(e, t, n, r);
		}
		let a = e._zod.parent;
		a && (o.ref ||= a, V(a, t, r), t.seen.get(a).isParent = !0);
	}
	let c = t.metadataRegistry.get(e);
	return c && B(o.schema, c), t.io === "input" && H(e) && (delete o.schema.examples, delete o.schema.default), t.io === "input" && "_prefault" in o.schema && ((r = o.schema).default ?? (r.default = o.schema._prefault)), delete o.schema._prefault, t.seen.get(e).schema;
}
function ua(e) {
	return e.replace(/~/g, "~0").replace(/\//g, "~1");
}
function da(e, t) {
	let n = e.seen.get(t);
	if (!n) throw Error("Unprocessed schema. This is a bug in Zod.");
	if (e.external && e.sharedDefsExtractedFor === e.external) return;
	let r = /* @__PURE__ */ new Map();
	for (let t of e.seen.entries()) {
		let n = e.metadataRegistry.get(t[0])?.id;
		if (n) {
			let e = r.get(n);
			if (e && e !== t[0]) throw Error(`Duplicate schema id "${n}" detected during JSON Schema conversion. Two different schemas cannot share the same id when converted together.`);
			r.set(n, t[0]);
		}
	}
	let i = (t) => {
		let r = e.target === "draft-2020-12" ? "$defs" : "definitions";
		if (e.external) {
			let n = e.external.registry.get(t[0])?.id, i = e.external.uri ?? ((e) => e);
			if (n) return { ref: i(n) };
			let a = t[1].defId ?? t[1].schema.id ?? `schema${e.counter++}`;
			return t[1].defId = a, {
				defId: a,
				ref: `${i("__shared")}#/${r}/${ua(a)}`
			};
		}
		let i = `#/${r}/`;
		if (t[1] === n && !t[1].schema.id) return { ref: "#" };
		let a = t[1].schema.id ?? `__schema${e.counter++}`;
		return {
			defId: a,
			ref: i + ua(a)
		};
	}, a = (e) => {
		if (e[1].schema.$ref) return;
		let t = e[1], { ref: n, defId: r } = i(e);
		t.def = { ...t.schema }, r && (t.defId = r);
		let a = t.schema;
		for (let e in a) delete a[e];
		a.$ref = n;
	};
	if (e.cycles === "throw") for (let t of e.seen.entries()) {
		let e = t[1];
		if (e.cycle) throw Error(`Cycle detected: #/${e.cycle?.join("/")}/<root>

Set the \`cycles\` parameter to \`"ref"\` to resolve cyclical schemas with defs.`);
	}
	for (let n of e.seen.entries()) {
		let r = n[1];
		if (t === n[0]) a(n);
		else {
			if (e.external) {
				let r = e.external.registry.get(n[0])?.id;
				if (t !== n[0] && r) {
					a(n);
					continue;
				}
			}
			(e.metadataRegistry.get(n[0])?.id || r.cycle || r.count > 1 && e.reused === "ref") && a(n);
		}
	}
	e.external && (e.sharedDefsExtractedFor = e.external);
}
function fa(e) {
	let t = e.anyOf;
	if (!Array.isArray(t) || t.length === 0 || e.type !== void 0) return;
	let n = [];
	for (let e of t) {
		if (!e || typeof e != "object") return;
		fa(e);
		let t = Object.keys(e);
		if (t.length !== 1 || t[0] !== "type") return;
		let r = e.type;
		for (let e of Array.isArray(r) ? r : [r]) {
			if (typeof e != "string") return;
			n.includes(e) || n.push(e);
		}
	}
	delete e.anyOf, e.type = n.length === 1 ? n[0] : n;
}
var pa = /* @__PURE__ */ new Set([
	"type",
	"properties",
	"required",
	"additionalProperties"
]), ma = ["oneOf", "anyOf"];
function ha(e) {
	let t = e.additionalProperties;
	return t === void 0 || t === !1 || typeof t != "object" || !t ? null : Object.keys(t).length ? t : null;
}
function ga(e) {
	let t = [];
	for (let n of e) {
		if (typeof n != "object" || n.type !== "object") return null;
		for (let e in n) if (!pa.has(e)) return null;
		t.push(n);
	}
	let n = {}, r = /* @__PURE__ */ new Set();
	for (let e of t) {
		for (let r in e.properties) {
			if (Object.prototype.hasOwnProperty.call(n, r)) continue;
			let e = [];
			for (let n of t) {
				let t = n.properties?.[r] ?? ha(n);
				t != null && (e.some((e) => JSON.stringify(e) === JSON.stringify(t)) || e.push(t));
			}
			g(n, r, e.length === 1 ? e[0] : ga(e) ?? { allOf: e });
		}
		for (let t of e.required ?? []) r.add(t);
	}
	let i = {
		type: "object",
		properties: n
	};
	if (r.size && (i.required = [...r]), t.every((e) => e.additionalProperties === !1)) i.additionalProperties = !1;
	else {
		let e = [];
		for (let n of t) {
			let t = ha(n);
			t && !e.some((e) => JSON.stringify(e) === JSON.stringify(t)) && e.push(t);
		}
		e.length === 1 ? i.additionalProperties = e[0] : e.length > 1 && (i.additionalProperties = { allOf: e });
	}
	return i;
}
function _a(e) {
	let t = e.allOf;
	if (!Array.isArray(t) || t.length < 2) return;
	for (let t of pa) if (t in e) return;
	let n = t.filter((e) => ma.some((t) => Array.isArray(e[t]))), r = null;
	if (!n.length) r = ga(t);
	else {
		let e = n[0], i = ma.find((t) => Array.isArray(e[t]));
		if (Object.keys(e).length !== 1) return;
		let a = t.filter((t) => t !== e), o = e[i].map((e) => ga([...a, e]));
		if (o.some((e) => !e)) return;
		r = { [i]: o };
	}
	r && (delete e.allOf, B(e, r));
}
function va(e, t) {
	let n = e.seen.get(t);
	if (!n) throw Error("Unprocessed schema. This is a bug in Zod.");
	let r = (t) => {
		let n = e.seen.get(t);
		if (n.ref === null) return;
		let i = n.def ?? n.schema, a = { ...i }, o = n.ref;
		if (n.ref = null, o) {
			r(o);
			let n = e.seen.get(o), s = n.schema;
			if (s.$ref && (e.target === "draft-07" || e.target === "draft-04" || e.target === "openapi-3.0") ? (i.allOf = i.allOf ?? [], i.allOf.push(s)) : B(i, s), B(i, a), t._zod.parent === o) for (let e in i) e !== "$ref" && e !== "allOf" && (e in a || delete i[e]);
			if (s.$ref && n.def) for (let e in i) e !== "$ref" && e !== "allOf" && e in n.def && JSON.stringify(i[e]) === JSON.stringify(n.def[e]) && delete i[e];
		}
		let s = t._zod.parent;
		if (s && s !== o) {
			r(s);
			let t = e.seen.get(s);
			if (t?.schema.$ref && (i.$ref = t.schema.$ref, t.def)) for (let e in i) e !== "$ref" && e !== "allOf" && e in t.def && JSON.stringify(i[e]) === JSON.stringify(t.def[e]) && delete i[e];
		}
		e.override({
			zodSchema: t,
			jsonSchema: i,
			path: n.path ?? []
		});
	};
	if (!e.external || e.sharedEmitDoneFor !== e.external) {
		for (let t of [...e.seen.entries()].reverse()) r(t[0]);
		if (e.target !== "openapi-3.0") for (let t of e.seen.entries()) fa(t[1].def ?? t[1].schema);
		for (let t of e.deferred) t();
		if (e.intersections.length) {
			let t = /* @__PURE__ */ new Map();
			for (let n of e.seen.values()) for (let e of [n.schema, n.def]) {
				let n = e?.allOf;
				if (!Array.isArray(n)) continue;
				let r = t.get(n);
				r ? r.push(e) : t.set(n, [e]);
			}
			for (let n of e.intersections) for (let e of t.get(n) ?? []) _a(e);
		}
	}
	let i = {};
	if (e.target === "draft-2020-12" ? i.$schema = "https://json-schema.org/draft/2020-12/schema" : e.target === "draft-07" ? i.$schema = "http://json-schema.org/draft-07/schema#" : e.target === "draft-04" ? i.$schema = "http://json-schema.org/draft-04/schema#" : e.target, e.external?.uri) {
		let n = e.external.registry.get(t)?.id;
		if (!n) throw Error("Schema is missing an `id` property");
		i.$id = e.external.uri(n);
	}
	B(i, n.defId ? n.schema : n.def ?? n.schema);
	let a = e.metadataRegistry.get(t)?.id;
	a !== void 0 && i.id === a && delete i.id;
	let o = e.external?.defs ?? {};
	if (!e.external || e.sharedEmitDoneFor !== e.external) for (let t of e.seen.entries()) {
		let e = t[1];
		e.def && e.defId && (e.def.id === e.defId && delete e.def.id, g(o, e.defId, e.def));
	}
	e.external && (e.sharedEmitDoneFor = e.external), e.external || Object.keys(o).length > 0 && (e.target === "draft-2020-12" ? i.$defs = o : i.definitions = o);
	try {
		let n = JSON.parse(JSON.stringify(i));
		return Object.defineProperty(n, "~standard", {
			value: {
				...t["~standard"],
				jsonSchema: {
					input: ba(t, "input", e.processors),
					output: ba(t, "output", e.processors)
				}
			},
			enumerable: !1,
			writable: !1
		}), n;
	} catch {
		throw Error("Error converting schema to JSON.");
	}
}
function H(e, t) {
	let n = t ?? { seen: /* @__PURE__ */ new Set() };
	if (n.seen.has(e)) return !1;
	n.seen.add(e);
	let r = e._zod.def;
	if (r.type === "transform") return !0;
	if (r.type === "array") return H(r.element, n);
	if (r.type === "set") return H(r.valueType, n);
	if (r.type === "lazy") return H(r.getter(), n);
	if (r.type === "promise" || r.type === "optional" || r.type === "nonoptional" || r.type === "nullable" || r.type === "readonly" || r.type === "default" || r.type === "prefault" || r.type === "catch") return H(r.innerType, n);
	if (r.type === "intersection") return H(r.left, n) || H(r.right, n);
	if (r.type === "record" || r.type === "map") return H(r.keyType, n) || H(r.valueType, n);
	if (r.type === "pipe") return e._zod.traits.has("$ZodCodec") ? !0 : H(r.in, n) || H(r.out, n);
	if (r.type === "object") {
		for (let e in r.shape) if (H(r.shape[e], n)) return !0;
		return !1;
	}
	if (r.type === "union") {
		for (let e of r.options) if (H(e, n)) return !0;
		return !1;
	}
	if (r.type === "tuple") {
		for (let e of r.items) if (H(e, n)) return !0;
		return !!(r.rest && H(r.rest, n));
	}
	return !1;
}
var ya = (e, t = {}) => (n) => {
	let r = ca({
		...n,
		processors: t
	});
	return V(e, r), da(r, e), va(r, e);
}, ba = (e, t, n = {}) => (r) => {
	let { libraryOptions: i, target: a } = r ?? {}, o = ca({
		...i ?? {},
		target: a,
		io: t,
		processors: n
	});
	return V(e, o), da(o, e), va(o, e);
}, U = (e, t, n) => {
	(e[t] === void 0 || n > e[t]) && (e[t] = n);
}, W = (e, t, n) => {
	(e[t] === void 0 || n < e[t]) && (e[t] = n);
}, xa = (e, t) => {
	U(e, "minimum", t), W(e, "maximum", t);
}, Sa = (e, t) => {
	e.multipleOf ??= [], e.multipleOf.includes(t) || e.multipleOf.push(t);
}, Ca = (e, t) => {
	e.patterns ??= /* @__PURE__ */ new Set(), e.patterns.add(t);
}, wa = (e, t) => {
	e.mime = e.mime ? e.mime.filter((e) => t.includes(e)) : [...t];
}, Ta = (e, t) => {
	e.format = t, t.includes("int") && (e.isInt = !0);
}, Ea = (e, t) => U(e, "minimum", t.minimum), Da = (e, t) => W(e, "maximum", t.maximum), Oa = (e) => (t, n) => {
	Ta(t, n.format);
	let [r, i] = e[n.format];
	U(t, "minimum", r), W(t, "maximum", i);
}, ka = {
	greater_than: (e, t) => U(e, t.inclusive ? "minimum" : "exclusiveMinimum", t.value),
	less_than: (e, t) => W(e, t.inclusive ? "maximum" : "exclusiveMaximum", t.value),
	multiple_of: (e, t) => Sa(e, t.value),
	number_format: Oa(Te),
	bigint_format: Oa(Ee),
	min_length: Ea,
	max_length: Da,
	length_equals: (e, t) => xa(e, t.length),
	min_size: Ea,
	max_size: Da,
	size_equals: (e, t) => xa(e, t.size),
	string_format: (e, t) => {
		Ta(e, t.format), t.pattern && Ca(e, t.pattern), (t.format === "base64" || t.format === "base64url") && (e.contentEncoding = t.format), (t.local || t.precision === -1) && (e.laxFormat = !0);
	},
	mime_type: (e, t) => wa(e, t.mime)
};
function Aa(e) {
	let t = {}, n = e._zod.def, r = e._zod.traits.has("$ZodCheck") ? [e, ...n.checks ?? []] : n.checks ?? [];
	for (let e of r) ka[e._zod.def.check]?.(t, e._zod.def);
	let i = e._zod.bag;
	i.minimum !== void 0 && U(t, "minimum", i.minimum), i.exclusiveMinimum !== void 0 && U(t, "exclusiveMinimum", i.exclusiveMinimum), i.maximum !== void 0 && W(t, "maximum", i.maximum), i.exclusiveMaximum !== void 0 && W(t, "exclusiveMaximum", i.exclusiveMaximum), i.multipleOf !== void 0 && Sa(t, i.multipleOf), i.format !== void 0 && (t.format ??= i.format, i.format.includes("int") && (t.isInt = !0)), i.mime && wa(t, i.mime);
	for (let e of i.patterns ?? []) Ca(t, e);
	return t;
}
var ja = {
	guid: "uuid",
	url: "uri",
	datetime: "date-time",
	json_string: "json-string",
	regex: ""
}, Ma = /* @__PURE__ */ new Map([[ir, Xt], [or, Zt]]), Na = (e) => Ma.get(e) ?? e, Pa = (e, t, n, r) => {
	let i = n;
	i.type = "string";
	let { minimum: a, maximum: o, format: s, patterns: c, contentEncoding: l, laxFormat: u } = Aa(e);
	if (typeof a == "number" && (i.minLength = a), typeof o == "number" && (i.maxLength = o), s && (i.format = ja[s] ?? s, i.format === "" && delete i.format, (s === "time" || u) && delete i.format), l && (i.contentEncoding = l), c && c.size > 0) {
		let e = [...c].map(Na);
		e.length === 1 ? i.pattern = e[0].source : e.length > 1 && (i.allOf = [...e.map((e) => ({
			...t.target === "draft-07" || t.target === "draft-04" || t.target === "openapi-3.0" ? { type: "string" } : {},
			pattern: e.source
		}))]);
	}
}, Fa = (e, t, n, r) => {
	n.not = {};
}, Ia = (e, t, n, r) => {
	let i = re(e._zod.def.entries);
	i.length === 0 ? n.not = {} : (i.every((e) => typeof e == "number") && (n.type = "number"), i.every((e) => typeof e == "string") && (n.type = "string"), n.enum = i);
}, La = (e, t, n, r) => {
	la(e, t, n, r, "Custom types cannot be represented in JSON Schema");
}, Ra = (e, t, n, r) => {
	la(e, t, n, r, "Transforms cannot be represented in JSON Schema");
}, za = (e, t, n, r) => {
	let i = n, a = e._zod.def, { minimum: o, maximum: s } = Aa(e);
	typeof o == "number" && (i.minItems = o), typeof s == "number" && (i.maxItems = s), i.type = "array", i.items = V(a.element, t, {
		...r,
		path: [...r.path, "items"]
	});
};
function Ba(e) {
	let t = e._zod.def;
	return t.type === "pipe" && t.in._zod.traits.has("$ZodTransform") ? Ba(t.out) : t.type === "catch" ? Ba(t.innerType) : e._zod.optin;
}
var Va = (e, t, n, r) => {
	let i = n, a = e._zod.def, o = a.shape;
	if (Object.getOwnPropertySymbols(o).length && la(e, t, i, r, "Symbol keys cannot be represented in JSON Schema")) return;
	i.type = "object", i.properties = {};
	for (let e in o) g(i.properties, e, V(o[e], t, {
		...r,
		path: [
			...r.path,
			"properties",
			e
		]
	}));
	let s = [];
	for (let e of Object.keys(o)) {
		let n = a.shape[e];
		(t.io === "input" ? Ba(n) === void 0 : n._zod.optout === void 0) && s.push(e);
	}
	s.length > 0 && (i.required = s), a.catchall?._zod.def.type === "never" ? i.additionalProperties = !1 : a.catchall ? a.catchall && (i.additionalProperties = V(a.catchall, t, {
		...r,
		path: [...r.path, "additionalProperties"]
	})) : t.io === "output" && (i.additionalProperties = !1);
}, Ha = (e, t, n, r) => {
	let i = e._zod.def, a = i.inclusive === !1, o = i.options.map((e, n) => V(e, t, {
		...r,
		path: [
			...r.path,
			a ? "oneOf" : "anyOf",
			n
		]
	}));
	a ? n.oneOf = o : n.anyOf = o;
}, Ua = (e, t, n, r) => {
	let i = e._zod.def, a = V(i.left, t, {
		...r,
		path: [
			...r.path,
			"allOf",
			0
		]
	}), o = V(i.right, t, {
		...r,
		path: [
			...r.path,
			"allOf",
			1
		]
	}), s = (e) => "allOf" in e && Object.keys(e).length === 1, c = [...s(a) ? a.allOf : [a], ...s(o) ? o.allOf : [o]];
	n.allOf = c, t.intersections.push(c);
}, Wa = (e, t, n, r) => {
	let i = e._zod.def, a = V(i.innerType, t, r), o = t.seen.get(e);
	t.target === "openapi-3.0" ? (o.ref = i.innerType, n.nullable = !0) : n.anyOf = [a, { type: "null" }];
}, Ga = (e, t, n, r) => {
	let i = e._zod.def;
	V(i.innerType, t, r);
	let a = t.seen.get(e);
	a.ref = i.innerType;
}, Ka = Symbol();
function qa(e, t, n, r, i) {
	let a = !1, o = JSON.stringify(e, (e, t) => typeof t == "bigint" ? (a = !0, null) : t);
	return a ? (la(t, n, r, i, "BigInt defaults cannot be represented in JSON Schema"), Ka) : JSON.parse(o);
}
var Ja = (e, t, n, r) => {
	let i = e._zod.def;
	V(i.innerType, t, r);
	let a = t.seen.get(e);
	a.ref = i.innerType;
	let o = qa(i.defaultValue, e, t, n, r);
	o !== Ka && (n.default = o);
}, Ya = (e, t, n, r) => {
	let i = e._zod.def;
	V(i.innerType, t, r);
	let a = t.seen.get(e);
	if (a.ref = i.innerType, t.io !== "input") return;
	let o = qa(i.defaultValue, e, t, n, r);
	o !== Ka && (n._prefault = o);
}, Xa = (e, t, n, r) => {
	let i = e._zod.def;
	V(i.innerType, t, r);
	let a = t.seen.get(e);
	a.ref = i.innerType;
	let o;
	try {
		o = i.catchValue(void 0);
	} catch {
		la(e, t, n, r, "Dynamic catch values are not supported in JSON Schema");
		return;
	}
	n.default = o;
}, Za = (e, t, n, r) => {
	let i = e._zod.def, a = i.in._zod.traits.has("$ZodTransform"), o = t.io === "input" ? a ? i.out : i.in : i.out;
	V(o, t, r);
	let s = t.seen.get(e);
	s.ref = o;
}, Qa = (e, t, n, r) => {
	let i = e._zod.def;
	V(i.innerType, t, r);
	let a = t.seen.get(e);
	a.ref = i.innerType, n.readOnly = !0;
}, $a = (e, t, n, r) => {
	let i = e._zod.def;
	V(i.innerType, t, r);
	let a = t.seen.get(e);
	a.ref = i.innerType;
}, eo = /* @__PURE__ */ new WeakSet([Object.prototype, Error.prototype]);
function to(e, t, n) {
	Object.defineProperty(e, t, {
		configurable: !0,
		enumerable: !1,
		get() {
			let e = n(this);
			return Object.defineProperty(this, t, {
				value: e,
				configurable: !0,
				writable: !0
			}), e;
		},
		set(e) {
			Object.defineProperty(this, t, {
				value: e,
				configurable: !0,
				writable: !0
			});
		}
	});
}
var G = /*@__PURE__*/ k("ZodError", (e, t) => {
	ut.init(e, t), e.name = "ZodError";
	let n = Object.getPrototypeOf(e);
	eo.has(n) || (eo.add(n), to(n, "format", (e) => (t) => pt(e, t)), to(n, "flatten", (e) => (t) => ft(e, t)), to(n, "addIssue", (e) => (t) => {
		e.issues.push(t), e.message = JSON.stringify(e.issues, ae, 2);
	}), to(n, "addIssues", (e) => (t) => {
		e.issues.push(...t), e.message = JSON.stringify(e.issues, ae, 2);
	}), Object.defineProperty(n, "isEmpty", {
		configurable: !0,
		enumerable: !1,
		get() {
			return this.issues.length === 0;
		}
	}));
}, void 0, { Parent: Error }), no = /* @__PURE__ */ ht(G), ro = /* @__PURE__ */ gt(G), io = /* @__PURE__ */ _t(G), ao = /* @__PURE__ */ yt(G), oo = /* @__PURE__ */ Tt(G), so = /* @__PURE__ */ Et(G), co = /* @__PURE__ */ Dt(G), lo = /* @__PURE__ */ Ot(G), uo = /* @__PURE__ */ kt(G), fo = /* @__PURE__ */ At(G), po = /* @__PURE__ */ jt(G), mo = /* @__PURE__ */ Mt(G);
// node_modules/.pnpm/zod@4.6.7/node_modules/zod/v4/classic/schemas.js
function ho() {
	j.localeError || M(ui());
}
function go() {
	j.memoizer || M({ memoizer: si() });
}
var K = /*@__PURE__*/ k("ZodType", (e, t) => (ho(), P.init(e, t), e.def = t, e.type = t.type, e), {
	check(...e) {
		let t = this.def;
		return this.clone(y(t, { checks: [...t.checks ?? [], ...e.map((e) => typeof e == "function" ? { _zod: {
			check: e,
			def: { check: "custom" },
			onattach: []
		} } : e)] }), { parent: !0 });
	},
	with(...e) {
		return this.check(...e);
	},
	clone(e, t) {
		return b(this, e, t);
	},
	brand() {
		return this;
	},
	register(e, t) {
		return e.add(this, t), this;
	},
	refine(e, t) {
		return this.check(ws(e, t));
	},
	superRefine(e, t) {
		return this.check(Ts(e, t));
	},
	overwrite(e) {
		return this.check(/* @__PURE__ */ z(e));
	},
	optional() {
		return os(this);
	},
	exactOptional() {
		return cs(this);
	},
	nullable() {
		return us(this);
	},
	nullish() {
		return os(us(this));
	},
	nonoptional(e) {
		return gs(this, e);
	},
	array() {
		return Jo(this);
	},
	or(e) {
		return Qo([this, e]);
	},
	and(e) {
		return es(this, e);
	},
	transform(e) {
		return bs(this, is(e));
	},
	default(e) {
		return fs(this, e);
	},
	prefault(e) {
		return ms(this, e);
	},
	catch(e) {
		return vs(this, e);
	},
	pipe(e) {
		return bs(this, e);
	},
	readonly() {
		return Ss(this);
	},
	describe(e) {
		let t = this.clone();
		return R.add(t, { description: e }), t;
	},
	meta(...e) {
		if (e.length === 0) return R.get(this);
		let t = this.clone();
		return R.add(t, e[0]), t;
	},
	isOptional() {
		return this.safeParse(void 0).success;
	},
	isNullable() {
		return this.safeParse(null).success;
	},
	apply(e, ...t) {
		return t.length === 0 ? e(this) : e(this, ...t);
	},
	get "~standard"() {
		return Ge(this, "~standard", {
			...En(this),
			jsonSchema: {
				input: ba(this, "input"),
				output: ba(this, "output")
			}
		});
	},
	set "~standard"(e) {
		E(this, "~standard", e);
	},
	parse: function e(t, n) {
		return no(this, t, n, { callee: e });
	},
	parseAsync: async function e(t, n) {
		return await ro(this, t, n, { callee: e });
	},
	safeParse(e, t) {
		return io(this, e, t);
	},
	async safeParseAsync(e, t) {
		return ao(this, e, t);
	},
	get spa() {
		return this?.safeParseAsync;
	},
	set spa(e) {
		E(this, "spa", e);
	},
	validate(e, t) {
		return St(this, e, t);
	},
	validateAsync(e, t) {
		return wt(this, e, t);
	},
	encode: function e(t, n) {
		return oo(this, t, n, { callee: e });
	},
	decode: function e(t, n) {
		return so(this, t, n, { callee: e });
	},
	encodeAsync: async function e(t, n) {
		return await co(this, t, n, { callee: e });
	},
	decodeAsync: async function e(t, n) {
		return await lo(this, t, n, { callee: e });
	},
	safeEncode(e, t) {
		return uo(this, e, t);
	},
	safeDecode(e, t) {
		return fo(this, e, t);
	},
	async safeEncodeAsync(e, t) {
		return po(this, e, t);
	},
	async safeDecodeAsync(e, t) {
		return mo(this, e, t);
	},
	toJSONSchema(e) {
		return ya(this, {})(e);
	},
	get description() {
		return R.get(this)?.description;
	},
	get _def() {
		return this._zod.def;
	}
}), _o = /*@__PURE__*/ k("_ZodString", (e, t) => {
	Dn.init(e, t), K.init(e, t), e._zod.processJSONSchema = (t, n, r) => Pa(e, t, n, r);
}, /*@__PURE__*/ Ke({
	format: (e) => Aa(e).format ?? null,
	minLength: (e) => Aa(e).minimum ?? null,
	maxLength: (e) => Aa(e).maximum ?? null
}, {
	regex(...e) {
		return this.check(/* @__PURE__ */ qi(...e));
	},
	includes(...e) {
		return this.check(/* @__PURE__ */ Xi(...e));
	},
	startsWith(...e) {
		return this.check(/* @__PURE__ */ Zi(...e));
	},
	endsWith(...e) {
		return this.check(/* @__PURE__ */ Qi(...e));
	},
	min(...e) {
		return this.check(/* @__PURE__ */ Gi(...e));
	},
	max(...e) {
		return this.check(/* @__PURE__ */ Wi(...e));
	},
	length(...e) {
		return this.check(/* @__PURE__ */ Ki(...e));
	},
	nonempty(...e) {
		return this.check(/* @__PURE__ */ Gi(1, ...e));
	},
	lowercase(e) {
		return this.check(/* @__PURE__ */ Ji(e));
	},
	uppercase(e) {
		return this.check(/* @__PURE__ */ Yi(e));
	},
	trim() {
		return this.check(/* @__PURE__ */ ea());
	},
	normalize(...e) {
		return this.check(/* @__PURE__ */ $i(...e));
	},
	toLowerCase() {
		return this.check(/* @__PURE__ */ ta());
	},
	toUpperCase() {
		return this.check(/* @__PURE__ */ na());
	},
	slugify() {
		return this.check(/* @__PURE__ */ ra());
	}
})), vo = /*@__PURE__*/ k("ZodString", (e, t) => {
	Dn.init(e, t), _o.init(e, t);
}, {
	email(e) {
		return this.check(/* @__PURE__ */ gi(Co, e));
	},
	url(e) {
		return this.check(/* @__PURE__ */ Si(Do, e));
	},
	jwt(e) {
		return this.check(/* @__PURE__ */ Li(Ho, e));
	},
	emoji(e) {
		return this.check(/* @__PURE__ */ Ci(Oo, e));
	},
	guid(e) {
		return this.check(/* @__PURE__ */ _i(wo, e));
	},
	uuid(e) {
		return this.check(/* @__PURE__ */ vi(To, e));
	},
	uuidv4(e) {
		return this.check(/* @__PURE__ */ yi(To, e));
	},
	uuidv6(e) {
		return this.check(/* @__PURE__ */ bi(To, e));
	},
	uuidv7(e) {
		return this.check(/* @__PURE__ */ xi(To, e));
	},
	nanoid(e) {
		return this.check(/* @__PURE__ */ wi(ko, e));
	},
	cuid(e) {
		return this.check(/* @__PURE__ */ Ti(Ao, e));
	},
	cuid2(e) {
		return this.check(/* @__PURE__ */ Ei(jo, e));
	},
	ulid(e) {
		return this.check(/* @__PURE__ */ Di(Mo, e));
	},
	base64(e) {
		return this.check(/* @__PURE__ */ Pi(zo, e));
	},
	base64url(e) {
		return this.check(/* @__PURE__ */ Fi(Bo, e));
	},
	xid(e) {
		return this.check(/* @__PURE__ */ Oi(No, e));
	},
	ksuid(e) {
		return this.check(/* @__PURE__ */ ki(Po, e));
	},
	ipv4(e) {
		return this.check(/* @__PURE__ */ Ai(Fo, e));
	},
	ipv6(e) {
		return this.check(/* @__PURE__ */ ji(Io, e));
	},
	cidrv4(e) {
		return this.check(/* @__PURE__ */ Mi(Lo, e));
	},
	cidrv6(e) {
		return this.check(/* @__PURE__ */ Ni(Ro, e));
	},
	e164(e) {
		return this.check(/* @__PURE__ */ Ii(Vo, e));
	},
	datetime(e) {
		return this.check(/* @__PURE__ */ Ri(yo, e));
	},
	date(e) {
		return this.check(/* @__PURE__ */ zi(bo, e));
	},
	time(e) {
		return this.check(/* @__PURE__ */ Bi(xo, e));
	},
	duration(e) {
		return this.check(/* @__PURE__ */ Vi(So, e));
	}
});
function q(e) {
	return /* @__PURE__ */ hi(vo, e);
}
var J = /*@__PURE__*/ k("ZodStringFormat", (e, t) => {
	F.init(e, t), _o.init(e, t);
}), yo = /*@__PURE__*/ k("ZodISODateTime", (e, t) => {
	Kn.init(e, t), J.init(e, t);
}), bo = /*@__PURE__*/ k("ZodISODate", (e, t) => {
	qn.init(e, t), J.init(e, t);
}), xo = /*@__PURE__*/ k("ZodISOTime", (e, t) => {
	Jn.init(e, t), J.init(e, t);
}), So = /*@__PURE__*/ k("ZodISODuration", (e, t) => {
	Yn.init(e, t), J.init(e, t);
}), Co = /*@__PURE__*/ k("ZodEmail", (e, t) => {
	An.init(e, t), J.init(e, t);
}), wo = /*@__PURE__*/ k("ZodGUID", (e, t) => {
	On.init(e, t), J.init(e, t);
}), To = /*@__PURE__*/ k("ZodUUID", (e, t) => {
	kn.init(e, t), J.init(e, t);
});
function Eo(e) {
	return /* @__PURE__ */ vi(To, e);
}
var Do = /*@__PURE__*/ k("ZodURL", (e, t) => {
	Rn.init(e, t), J.init(e, t);
}), Oo = /*@__PURE__*/ k("ZodEmoji", (e, t) => {
	zn.init(e, t), J.init(e, t);
}), ko = /*@__PURE__*/ k("ZodNanoID", (e, t) => {
	Bn.init(e, t), J.init(e, t);
}), Ao = /*@__PURE__*/ k("ZodCUID", (e, t) => {
	Vn.init(e, t), J.init(e, t);
}), jo = /*@__PURE__*/ k("ZodCUID2", (e, t) => {
	Hn.init(e, t), J.init(e, t);
}), Mo = /*@__PURE__*/ k("ZodULID", (e, t) => {
	Un.init(e, t), J.init(e, t);
}), No = /*@__PURE__*/ k("ZodXID", (e, t) => {
	Wn.init(e, t), J.init(e, t);
}), Po = /*@__PURE__*/ k("ZodKSUID", (e, t) => {
	Gn.init(e, t), J.init(e, t);
}), Fo = /*@__PURE__*/ k("ZodIPv4", (e, t) => {
	Xn.init(e, t), J.init(e, t);
}), Io = /*@__PURE__*/ k("ZodIPv6", (e, t) => {
	$n.init(e, t), J.init(e, t);
}), Lo = /*@__PURE__*/ k("ZodCIDRv4", (e, t) => {
	er.init(e, t), J.init(e, t);
}), Ro = /*@__PURE__*/ k("ZodCIDRv6", (e, t) => {
	nr.init(e, t), J.init(e, t);
}), zo = /*@__PURE__*/ k("ZodBase64", (e, t) => {
	ar.init(e, t), J.init(e, t);
}), Bo = /*@__PURE__*/ k("ZodBase64URL", (e, t) => {
	cr.init(e, t), J.init(e, t);
}), Vo = /*@__PURE__*/ k("ZodE164", (e, t) => {
	lr.init(e, t), J.init(e, t);
}), Ho = /*@__PURE__*/ k("ZodJWT", (e, t) => {
	dr.init(e, t), J.init(e, t);
}), Uo = /*@__PURE__*/ k("ZodUnknown", (e, t) => {
	fr.init(e, t), K.init(e, t), e._zod.processJSONSchema = (e, t, n) => void 0;
});
function Wo() {
	return /* @__PURE__ */ Hi(Uo);
}
var Go = /*@__PURE__*/ k("ZodNever", (e, t) => {
	pr.init(e, t), K.init(e, t), e._zod.processJSONSchema = (t, n, r) => Fa(e, t, n, r);
});
function Ko(e) {
	return /* @__PURE__ */ Ui(Go, e);
}
var qo = /*@__PURE__*/ k("ZodArray", (e, t) => {
	go(), _r.init(e, t), K.init(e, t), e._zod.processJSONSchema = (t, n, r) => za(e, t, n, r), e.element = t.element;
}, {
	min(e, t) {
		return this.check(/* @__PURE__ */ Gi(e, t));
	},
	nonempty(e) {
		return this.check(/* @__PURE__ */ Gi(1, e));
	},
	max(e, t) {
		return this.check(/* @__PURE__ */ Wi(e, t));
	},
	length(e, t) {
		return this.check(/* @__PURE__ */ Ki(e, t));
	},
	unwrap() {
		return this.element;
	}
});
function Jo(e, t) {
	return /* @__PURE__ */ ia(qo, e, t);
}
var Yo = /*@__PURE__*/ k("ZodObject", (e, t) => {
	go(), Cr.init(e, t), K.init(e, t), e._zod.processJSONSchema = (t, n, r) => Va(e, t, n, r), Ze(e, "shape", (e) => e._zod.def.shape, !1);
}, {
	keyof() {
		return ns(Object.keys(this._zod.def.shape));
	},
	catchall(e) {
		return this.clone(y(this._zod.def, { catchall: e }));
	},
	passthrough() {
		return this.clone(y(this._zod.def, { catchall: Wo() }));
	},
	loose() {
		return this.clone(y(this._zod.def, { catchall: Wo() }));
	},
	strict() {
		return this.clone(y(this._zod.def, { catchall: Ko() }));
	},
	strip() {
		return this.clone(y(this._zod.def, { catchall: void 0 }));
	},
	extend(e) {
		return Ae(this, e);
	},
	safeExtend(e) {
		return Me(this, e);
	},
	merge(e) {
		return Ne(this, e);
	},
	pick(e) {
		return De(this, e);
	},
	omit(e) {
		return ke(this, e);
	},
	partial(...e) {
		return Pe(as, this, e[0]);
	},
	exactPartial(...e) {
		return Pe(ss, this, e[0], "exactPartial");
	},
	required(...e) {
		return Fe(hs, this, e[0]);
	}
});
function Xo(e, t) {
	return new Yo({
		type: "object",
		shape: e ?? {},
		...x(t)
	});
}
var Zo = /*@__PURE__*/ k("ZodUnion", (e, t) => {
	Tr.init(e, t), K.init(e, t), e._zod.processJSONSchema = (t, n, r) => Ha(e, t, n, r), e.options = t.options;
});
function Qo(e, t) {
	return new Zo({
		type: "union",
		options: e,
		...x(t)
	});
}
var $o = /*@__PURE__*/ k("ZodIntersection", (e, t) => {
	Er.init(e, t), K.init(e, t), e._zod.processJSONSchema = (t, n, r) => Ua(e, t, n, r);
});
function es(e, t) {
	return new $o({
		type: "intersection",
		left: e,
		right: t
	});
}
var ts = /*@__PURE__*/ k("ZodEnum", (e, t) => {
	kr.init(e, t), K.init(e, t), e._zod.processJSONSchema = (t, n, r) => Ia(e, t, n, r), e.enum = t.entries, e.options = [...e._zod.values];
	let n = new Set(Object.keys(t.entries));
	e.extract = (e, r) => {
		let i = {};
		for (let r of e) if (n.has(r)) i[r] = t.entries[r];
		else throw Error(`Key ${r} not found in enum`);
		return new ts({
			...t,
			checks: [],
			...x(r),
			entries: i
		});
	}, e.exclude = (e, r) => {
		let i = { ...t.entries };
		for (let t of e) if (n.has(t)) delete i[t];
		else throw Error(`Key ${t} not found in enum`);
		return new ts({
			...t,
			checks: [],
			...x(r),
			entries: i
		});
	};
});
function ns(e, t) {
	return new ts({
		type: "enum",
		entries: Array.isArray(e) ? Object.fromEntries(e.map((e) => [e, e])) : e,
		...x(t)
	});
}
var rs = /*@__PURE__*/ k("ZodTransform", (e, t) => {
	go(), Ar.init(e, t), K.init(e, t), e._zod.processJSONSchema = (t, n, r) => Ra(e, t, n, r), e._zod.parse = (n, r) => {
		if (r.direction === "backward") throw new it(e.constructor.name);
		n.addIssue = (r) => {
			if (typeof r == "string") n.issues.push(T(r, n.value, t));
			else {
				let t = r;
				t.fatal && (t.continue = !1), t.code ??= "custom", "input" in t || (t.input = n.value), t.inst ??= e, n.issues.push(T(t));
			}
		};
		let i = t.transform(n.value, n);
		return i instanceof Promise ? i.then((e) => (n.value = e, n)) : (n.value = i, n);
	};
});
function is(e) {
	return new rs({
		type: "transform",
		transform: e
	});
}
var as = /*@__PURE__*/ k("ZodOptional", (e, t) => {
	Mr.init(e, t), K.init(e, t), e._zod.processJSONSchema = (t, n, r) => $a(e, t, n, r), e.unwrap = () => e._zod.def.innerType;
});
function os(e) {
	return new as({
		type: "optional",
		innerType: e
	});
}
var ss = /*@__PURE__*/ k("ZodExactOptional", (e, t) => {
	Nr.init(e, t), K.init(e, t), e._zod.processJSONSchema = (t, n, r) => $a(e, t, n, r), e.unwrap = () => e._zod.def.innerType;
});
function cs(e) {
	return new ss({
		type: "optional",
		innerType: e
	});
}
var ls = /*@__PURE__*/ k("ZodNullable", (e, t) => {
	Pr.init(e, t), K.init(e, t), e._zod.processJSONSchema = (t, n, r) => Wa(e, t, n, r), e.unwrap = () => e._zod.def.innerType;
});
function us(e) {
	return new ls({
		type: "nullable",
		innerType: e
	});
}
var ds = /*@__PURE__*/ k("ZodDefault", (e, t) => {
	Fr.init(e, t), K.init(e, t), e._zod.processJSONSchema = (t, n, r) => Ja(e, t, n, r), e.unwrap = () => e._zod.def.innerType, e.removeDefault = e.unwrap;
});
function fs(e, t) {
	return new ds({
		type: "default",
		innerType: e,
		get defaultValue() {
			return typeof t == "function" ? t() : be(t);
		}
	});
}
var ps = /*@__PURE__*/ k("ZodPrefault", (e, t) => {
	Lr.init(e, t), K.init(e, t), e._zod.processJSONSchema = (t, n, r) => Ya(e, t, n, r), e.unwrap = () => e._zod.def.innerType;
});
function ms(e, t) {
	return new ps({
		type: "prefault",
		innerType: e,
		get defaultValue() {
			return typeof t == "function" ? t() : be(t);
		}
	});
}
var hs = /*@__PURE__*/ k("ZodNonOptional", (e, t) => {
	Rr.init(e, t), K.init(e, t), e._zod.processJSONSchema = (t, n, r) => Ga(e, t, n, r), e.unwrap = () => e._zod.def.innerType;
});
function gs(e, t) {
	return new hs({
		type: "nonoptional",
		innerType: e,
		...x(t)
	});
}
var _s = /*@__PURE__*/ k("ZodCatch", (e, t) => {
	Vr.init(e, t), K.init(e, t), e._zod.processJSONSchema = (t, n, r) => Xa(e, t, n, r), e.unwrap = () => e._zod.def.innerType, e.removeCatch = e.unwrap;
});
function vs(e, t) {
	return new _s({
		type: "catch",
		innerType: e,
		catchValue: typeof t == "function" ? t : $e(t)
	});
}
var ys = /*@__PURE__*/ k("ZodPipe", (e, t) => {
	Hr.init(e, t), K.init(e, t), e._zod.processJSONSchema = (t, n, r) => Za(e, t, n, r), e.in = t.in, e.out = t.out;
});
function bs(e, t) {
	return new ys({
		type: "pipe",
		in: e,
		out: t
	});
}
var xs = /*@__PURE__*/ k("ZodReadonly", (e, t) => {
	Wr.init(e, t), K.init(e, t), e._zod.processJSONSchema = (t, n, r) => Qa(e, t, n, r), e.unwrap = () => e._zod.def.innerType;
});
function Ss(e) {
	return new xs({
		type: "readonly",
		innerType: e
	});
}
var Cs = /*@__PURE__*/ k("ZodCustom", (e, t) => {
	Kr.init(e, t), K.init(e, t), e._zod.processJSONSchema = (t, n, r) => La(e, t, n, r);
});
function ws(e, t = {}) {
	return /* @__PURE__ */ aa(Cs, e, t);
}
function Ts(e, t) {
	return /* @__PURE__ */ oa(e, t);
}
// shared/app-preview-window.ts
var Es = Xo({
	entryKey: q().max(500).nullable(),
	targetId: q().min(1).max(200).nullable(),
	shell: Xo({
		id: q().min(1).max(4e3),
		idShort: q().max(2e3).nullable(),
		displayName: Jo(Xo({
			language: q().max(100),
			text: q().max(2e3)
		})).max(100)
	}).strict().nullable(),
	submodelId: q().min(1).max(4e3).nullable(),
	subPath: q().max(4e3)
}).strict(), Ds = Xo({
	projectId: Eo(),
	selection: Es
}).strict();
function Os(e, t) {
	let n = Ds.parse(t);
	return new URL(`/app-builder-preview/${n.projectId}`, e).href;
}
// shared/database-upgrade.ts
var ks = ".upgrading", As = ".upgrade-failed", js = 9e5, Ms = [
	"stack-aasx",
	"stack-import",
	"stack-export",
	"stack-logs"
], Ns = [
	"signing-key",
	"app-package",
	"app-project"
], Ps = [...Ms, ...Ns], Fs = {
	"stack-aasx": ["aasx"],
	"stack-import": ["zip", "json"],
	"stack-export": ["zip"],
	"stack-logs": ["txt"],
	"signing-key": ["pem", "key"],
	"app-package": ["zip"],
	"app-project": []
}, Is = /* @__PURE__ */ new Set([
	"stack-export",
	"stack-logs",
	"app-package"
]);
function Ls(e) {
	return e === "app-project";
}
function Rs(e) {
	return Is.has(e);
}
function zs(e) {
	return typeof e == "string" && Ps.includes(e);
}
// electron/preview-windows.ts
var Bs = class {
	create;
	#e = /* @__PURE__ */ new Map();
	constructor(e) {
		this.create = e;
	}
	async open(e) {
		let t = Ds.parse(e), n = this.#e.get(t.projectId);
		n || (n = this.create(t), this.#e.set(t.projectId, n), n.then((e) => {
			e.once("closed", () => {
				this.#e.get(t.projectId) === n && this.#e.delete(t.projectId);
			});
		}).catch(() => {
			this.#e.get(t.projectId) === n && this.#e.delete(t.projectId);
		}));
		let r = await n;
		if (r.isDestroyed()) return this.#e.delete(t.projectId), this.open(t);
		r.isMinimized() && r.restore(), r.focus();
	}
}, Vs = "X-Studio-Launch-Secret", Hs = "X-Studio-Broker-Secret", Us = "127.0.0.1", Ws = 15e3, Gs = [{
	name: "AASX package",
	extensions: ["aasx"]
}], Y = "studio-app", Ks = /^app-[0-9a-f]{16}$/;
m.registerSchemesAsPrivileged([{
	scheme: Y,
	privileges: {
		standard: !0,
		secure: !0,
		supportFetchAPI: !0,
		corsEnabled: !0
	}
}]);
var qs = process.env.STUDIO_BROKER_SECRET ?? t(32).toString("base64url"), X, Z, Js, Ys = !1, Xs = /* @__PURE__ */ new Map();
function Zs(e) {
	let t = new URL(e), n = /* @__PURE__ */ new Set([
		"127.0.0.1",
		"::1",
		"localhost"
	]);
	if (t.protocol !== "http:" || !n.has(t.hostname)) throw Error("The Electron development server URL must use HTTP on loopback.");
	return t.href;
}
async function Qs() {
	let e = s();
	await new Promise((t, n) => {
		e.once("error", n), e.listen(0, Us, t);
	});
	let t = e.address();
	if (!t || typeof t == "string") throw e.close(), Error("Could not allocate a loopback port for the Studio Service.");
	let n = t.port;
	return await new Promise((t, n) => {
		e.close((e) => e ? n(e) : t());
	}), n;
}
async function $s(e, t, r, a) {
	let o = `${a}${ks}`, s = `${a}${As}`, c = Date.now(), l = c + Ws, u, d = (e) => {
		u = e;
	};
	r.once("error", d);
	try {
		for (; Date.now() < l;) {
			if (u) throw u;
			if (r.exitCode !== null) throw Error(`The Studio Service exited during startup with code ${r.exitCode}.`);
			try {
				if ((await fetch(e, {
					headers: { [Vs]: t },
					signal: AbortSignal.timeout(1e3)
				})).ok) return;
			} catch {}
			if (n(s)) throw Error(await i(s, "utf8"));
			n(o) && (l = Math.min(Math.max(l, Date.now() + Ws), c + js)), await new Promise((e) => setTimeout(e, 100));
		}
	} finally {
		r.off("error", d);
	}
	throw Error(n(o) ? "Timed out while the local Studio Service moved its database to a newer PostgreSQL version." : "Timed out while starting the local Studio Service.");
}
async function ec() {
	if (!h.isEncryptionAvailable()) throw Error("The operating system credential store is not available.");
	if (process.platform === "linux" && h.getSelectedStorageBackend() === "basic_text") throw Error("No supported credential store (libsecret or kwallet) was found. BaSyx Studio does not store keys in plain text.");
	let e = c(u.getPath("userData"), "data-key.bin");
	if (n(e)) return h.decryptString(await i(e));
	let a = t(32).toString("base64url");
	return await r(u.getPath("userData"), { recursive: !0 }), await o(e, h.encryptString(a), { mode: 384 }), a;
}
async function tc() {
	let r = c(u.getAppPath(), ".output", "server", "index.mjs");
	if (!n(r)) throw Error("The packaged Studio Service entry point is missing.");
	let i = await Qs(), o = t(32).toString("base64url"), s = `http://${Us}:${i}/`, l = await ec(), f = c(u.getPath("userData"), "studio-data");
	return await a(c(f, `db${As}`), { force: !0 }), Js = e(process.execPath, [r], {
		env: {
			...process.env,
			ELECTRON_RUN_AS_NODE: "1",
			NITRO_HOST: Us,
			NITRO_PORT: String(i),
			NUXT_STUDIO_DEPLOYMENT_MODE: "desktop",
			STUDIO_DATA_DIR: f,
			STUDIO_DATA_KEY: l,
			STUDIO_LAUNCH_SECRET: o,
			STUDIO_BROKER_SECRET: qs,
			STUDIO_DENO_PATH: c(process.resourcesPath, "deno", process.platform === "win32" ? "deno.exe" : "deno")
		},
		stdio: [
			"ignore",
			"inherit",
			"inherit"
		]
	}), await $s(s, o, Js, c(f, "db")), Js.once("exit", (e, t) => {
		Ys || (d.showErrorBox("BaSyx Studio Service stopped", `The local Studio Service exited unexpectedly (${t ?? e ?? "unknown reason"}).`), u.quit());
	}), {
		launchSecret: o,
		url: s
	};
}
var nc = /* @__PURE__ */ new WeakSet();
function rc(e, t, n) {
	if (nc.has(e)) return;
	nc.add(e);
	let r = new URL(t).origin;
	e.protocol.handle(Y, async (e) => {
		let r = new URL(e.url);
		if (e.method !== "GET" || !Ks.test(r.hostname)) return new Response(null, { status: 404 });
		let i = await fetch(new URL(`app/${r.hostname}${r.pathname}${r.search}`, t), { headers: {
			[Hs]: qs,
			...n ? { [Vs]: n } : {}
		} }), a = new Headers(i.headers);
		return a.delete("content-encoding"), a.delete("content-length"), new Response(i.body, {
			status: i.status,
			headers: a
		});
	}), e.setPermissionRequestHandler((e, t, n, i) => {
		n(new URL(i.requestingUrl).origin === r);
	}), e.setPermissionCheckHandler((e, t, n) => n === r);
}
function ic(e) {
	for (let t = e?.parent; t; t = t.parent) if (t.url.startsWith(`${Y}:`)) return !0;
	return !1;
}
function ac(e, t) {
	let n = new URL(t).origin;
	e.webContents.on("will-frame-navigate", (e) => {
		if (e.isMainFrame) return;
		let t = new URL(e.url), r = e.frame?.url ? new URL(e.frame.url) : null;
		t.origin === n || t.protocol === `${Y}:` && (r?.protocol !== `${Y}:` || r.hostname === t.hostname) || (t.protocol === "https:" || t.protocol === "http:") && r?.protocol !== `${Y}:` && ic(e.frame) || e.preventDefault();
	});
}
async function oc(e, t, n) {
	let r = ee.fromPartition("studio");
	rc(r, e, t), t && r.webRequest.onBeforeSendHeaders({ urls: [`${e}*`] }, (e, n) => {
		n({ requestHeaders: {
			...e.requestHeaders,
			[Vs]: t
		} });
	});
	let i = new l({
		show: !1,
		title: n ? `Preview — ${$.name}` : $.name,
		...$.icon ? { icon: $.icon } : u.isPackaged ? {} : { icon: pc() },
		width: n ? 1e3 : 1440,
		height: n ? 760 : 900,
		minWidth: n ? 480 : 1024,
		minHeight: n ? 400 : 640,
		...n ? {} : {
			titleBarStyle: "hidden",
			trafficLightPosition: {
				x: 16,
				y: 17
			},
			titleBarOverlay: process.platform === "darwin" || { height: 48 }
		},
		webPreferences: {
			contextIsolation: !0,
			nodeIntegration: !1,
			sandbox: !0,
			session: r,
			preload: c(import.meta.dirname, "preload.cjs")
		}
	});
	if (n) {
		let e = i.webContents.id;
		Xs.set(e, n.selection), i.once("closed", () => Xs.delete(e));
	}
	dc(i), ac(i, e);
	let a = new URL(e).origin;
	i.webContents.on("will-navigate", (e, t) => {
		new URL(t).origin !== a && e.preventDefault();
	}), i.webContents.setWindowOpenHandler(({ url: e }) => {
		let t = new URL(e).protocol;
		return [
			"https:",
			"http:",
			"mailto:",
			"tel:"
		].includes(t) && te.openExternal(e), { action: "deny" };
	}), i.once("ready-to-show", () => i.show());
	try {
		return await i.loadURL(n ? Os(e, n) : e), !u.isPackaged && !n && i.webContents.openDevTools(), i;
	} catch (e) {
		throw i.destroy(), e;
	}
}
var sc = new Bs(async (e) => {
	if (!X) throw Error("The Studio Service is not running.");
	return oc(X, Z, e);
});
async function cc(e, t = {}) {
	if (!X) throw Error("The Studio Service is not running.");
	let n = await fetch(new URL(`api/studio/v1/${e}`, X), {
		method: t.method ?? "GET",
		headers: {
			[Hs]: qs,
			...Z ? { [Vs]: Z } : {},
			...t.body === void 0 ? {} : { "Content-Type": "application/json" }
		},
		body: t.body === void 0 ? void 0 : JSON.stringify(t.body),
		signal: AbortSignal.timeout(1e4)
	});
	if (!n.ok) throw Error(`The Studio Service answered with HTTP ${n.status}.`);
	return await n.json();
}
function Q(e) {
	let t = e.senderFrame;
	return !!(X && t && t === e.sender.mainFrame && new URL(t.url).origin === new URL(X).origin);
}
function lc() {
	f.handle("studio:get-app-preview-selection", (e) => {
		if (!Q(e)) throw Error("Untrusted sender.");
		return Xs.get(e.sender.id) ?? null;
	}), f.handle("studio:open-app-preview", async (e, t) => {
		if (!Q(e)) throw Error("Untrusted sender.");
		await sc.open(t);
	}), f.handle("studio:set-title-bar-colors", (e, t) => {
		if (!Q(e)) throw Error("Untrusted sender.");
		let { color: n, symbolColor: r } = t ?? {}, i = /^#[0-9A-F]{6}$/i;
		if (typeof n != "string" || typeof r != "string" || !i.test(n) || !i.test(r)) throw Error("Invalid title bar colours.");
		let a = l.fromWebContents(e.sender);
		a && process.platform !== "darwin" && a.setTitleBarOverlay({
			color: n,
			symbolColor: r,
			height: 48
		});
	}), f.handle("studio:choose-aasx-files", async (e) => {
		if (!Q(e)) throw Error("Untrusted sender.");
		let t = l.fromWebContents(e.sender), n = {
			properties: ["openFile", "multiSelections"],
			filters: Gs
		}, r = t ? await d.showOpenDialog(t, n) : await d.showOpenDialog(n);
		return r.canceled ? [] : Promise.all(r.filePaths.map((e) => cc("desktop/file-grants", {
			method: "POST",
			body: {
				path: e,
				purpose: "open"
			}
		})));
	}), f.handle("studio:choose-stack-files", (e, t, n) => uc(e, t, n)), f.handle("studio:choose-save-location", async (e, t) => {
		if (!Q(e)) throw Error("Untrusted sender.");
		let n = l.fromWebContents(e.sender), r = {
			defaultPath: typeof t == "string" ? t.replaceAll(/[/\\]/g, "_") : void 0,
			filters: Gs
		}, i = n ? await d.showSaveDialog(n, r) : await d.showSaveDialog(r);
		return i.canceled || !i.filePath ? null : cc("desktop/file-grants", {
			method: "POST",
			body: {
				path: i.filePath.toLowerCase().endsWith(".aasx") ? i.filePath : `${i.filePath}.aasx`,
				purpose: "save"
			}
		});
	});
}
async function uc(e, t, n) {
	if (!Q(e)) throw Error("Untrusted sender.");
	if (!zs(t)) throw Error("Unknown file kind.");
	let r = l.fromWebContents(e.sender), i = (e, n) => cc("desktop/file-grants", {
		method: "POST",
		body: {
			path: e,
			purpose: n,
			kind: t
		}
	}), a = [...Fs[t]];
	if (Rs(t)) {
		let e = typeof n == "string" && n ? n.replaceAll(/[/\\:*?"<>|]/g, "_").slice(0, 200) : t === "app-package" ? "app" : "basyx", o = a[0], s = {
			defaultPath: `${e}.${o}`,
			filters: [{
				name: o.toUpperCase(),
				extensions: a
			}]
		}, c = r ? await d.showSaveDialog(r, s) : await d.showSaveDialog(s);
		return c.canceled || !c.filePath ? [] : [await i(c.filePath.toLowerCase().endsWith(`.${o}`) ? c.filePath : `${c.filePath}.${o}`, "save")];
	}
	if (Ls(t)) {
		let e = r ? await d.showOpenDialog(r, { properties: ["openDirectory"] }) : await d.showOpenDialog({ properties: ["openDirectory"] });
		return e.canceled || !e.filePaths[0] ? [] : [await i(e.filePaths[0], "open")];
	}
	let o = t === "stack-aasx" ? {
		properties: ["openFile", "multiSelections"],
		filters: Gs
	} : {
		properties: ["openFile"],
		filters: [{
			name: t === "signing-key" ? "Private key (PEM)" : "BaSyx setup",
			extensions: a
		}]
	}, s = r ? await d.showOpenDialog(r, o) : await d.showOpenDialog(o);
	return s.canceled ? [] : Promise.all(s.filePaths.slice(0, 20).map((e) => i(e, "open")));
}
function dc(e) {
	let t = !1;
	e.on("close", (n) => {
		if (t) return;
		n.preventDefault();
		let r = Ys;
		cc("desktop/state").then((e) => e.unsavedWorkspaces).catch(() => []).then(async (n) => {
			if (n.length > 0) {
				let { response: t } = await d.showMessageBox(e, {
					type: "warning",
					buttons: ["Cancel", "Close without saving"],
					defaultId: 0,
					cancelId: 0,
					message: "Some packages have unsaved changes.",
					detail: n.join("\n")
				});
				if (t !== 1) {
					Ys = !1;
					return;
				}
			}
			t = !0, r ? u.quit() : e.close();
		});
	});
}
var $ = {
	name: "BaSyx Studio",
	icon: null
};
async function fc() {
	if (X) try {
		let e = await cc("context");
		if (!e.branding.customized) return;
		$.name = e.product.name, u.setAboutPanelOptions({
			applicationName: e.product.name,
			applicationVersion: u.getVersion(),
			version: "",
			copyright: [e.branding.organisation ? `© ${e.branding.organisation}` : null, `Powered by Eclipse BaSyx · ${ne.build.copyright}`].filter(Boolean).join("\n")
		});
		let t = e.branding.logoCompact ?? e.branding.favicon;
		if (t?.startsWith("/")) {
			let e = await fetch(new URL(t.slice(1), X), {
				headers: Z ? { [Vs]: Z } : {},
				signal: AbortSignal.timeout(1e4)
			});
			if (e.ok && e.headers.get("content-type") === "image/png") {
				let t = p.createFromBuffer(Buffer.from(await e.arrayBuffer()));
				if (!t.isEmpty()) {
					$.icon = t, u.dock?.setIcon(t);
					for (let e of l.getAllWindows()) e.setIcon(t);
				}
			}
		}
	} catch (e) {
		console.warn(`[studio] the branding could not be applied: ${e instanceof Error ? e.message : String(e)}`);
	}
}
function pc() {
	return c(u.getAppPath(), "build", "icon.png");
}
async function mc() {
	lc(), u.setAboutPanelOptions({
		applicationName: ne.productName,
		applicationVersion: u.getVersion(),
		version: "",
		copyright: ne.build.copyright,
		...u.isPackaged ? {} : { iconPath: pc() }
	}), !u.isPackaged && process.platform === "darwin" && u.dock?.setIcon(pc());
	let e = process.env.VITE_DEV_SERVER_URL;
	if (!u.isPackaged) {
		if (!e) throw Error("The Electron development server URL is missing.");
		X = Zs(e), await fc(), await oc(X);
		return;
	}
	let t = await tc();
	X = t.url, Z = t.launchSecret, await fc(), await oc(X, Z);
}
function hc(e) {
	let t = e instanceof Error ? e.message : "Unknown startup error.";
	d.showErrorBox("BaSyx Studio could not start", t), u.quit();
}
process.env.STUDIO_USER_DATA_DIR && u.setPath("userData", process.env.STUDIO_USER_DATA_DIR), u.requestSingleInstanceLock() ? (u.on("second-instance", () => {
	let [e] = l.getAllWindows();
	e && (e.isMinimized() && e.restore(), e.focus());
}), u.whenReady().then(mc).catch(hc)) : u.quit(), u.on("activate", () => {
	l.getAllWindows().length === 0 && X && oc(X, Z).catch(hc);
}), u.on("before-quit", () => {
	Ys = !0;
}), u.on("will-quit", () => {
	Js?.kill(), Js = void 0;
}), u.on("window-all-closed", () => {
	process.platform !== "darwin" && u.quit();
});
export {};
