import { useEffect, useRef, useState } from "react";
import { convertFileSrc, invoke } from "@tauri-apps/api/core";
import { disable, enable, isEnabled } from "@tauri-apps/plugin-autostart";

interface HistoryItem {
  path: string;
  name: string;
}

/** 最近截图:点击复制,右上角入口打开目录 */
function HistoryGrid() {
  const [items, setItems] = useState<HistoryItem[]>([]);
  const [copied, setCopied] = useState<string | null>(null);

  const refresh = () => {
    void invoke<HistoryItem[]>("list_history").then(setItems).catch(() => {});
  };
  useEffect(() => {
    refresh();
    const t = window.setInterval(refresh, 4000);
    return () => window.clearInterval(t);
  }, []);

  if (items.length === 0) return null;
  return (
    <div className="mt-5 w-full">
      <div className="mb-2 flex items-center justify-between">
        <span className="text-[13px] font-medium text-neutral-600 dark:text-neutral-300">
          最近截图
        </span>
        <button
          onClick={() => void invoke("reveal_history")}
          className="text-xs text-[#0A84FF]"
        >
          在访达中显示
        </button>
      </div>
      <div className="grid max-h-40 grid-cols-4 gap-2 overflow-y-auto">
        {items.map((it) => (
          <button
            key={it.path}
            title={`${it.name} · 点击复制`}
            onClick={() => {
              void invoke("copy_history_item", { path: it.path }).then(() => {
                setCopied(it.path);
                window.setTimeout(() => setCopied(null), 1000);
              });
            }}
            className="relative aspect-[4/3] overflow-hidden rounded-lg border border-black/10 bg-neutral-100 transition-transform active:scale-95 dark:border-white/10 dark:bg-neutral-800"
          >
            <img
              src={convertFileSrc(it.path)}
              className="h-full w-full object-cover"
              loading="lazy"
              alt=""
            />
            {copied === it.path && (
              <span className="absolute inset-0 flex items-center justify-center bg-black/55 text-[11px] font-medium text-white">
                已复制 ✓
              </span>
            )}
          </button>
        ))}
      </div>
    </div>
  );
}

type Perm = "checking" | "denied" | "granted" | "justGranted";

const MOD_SYMBOL: Record<string, string> = {
  ctrl: "⌃",
  alt: "⌥",
  shift: "⇧",
  cmd: "⌘",
};

function prettyHotkey(hk: string) {
  return hk
    .split("+")
    .map((p) => MOD_SYMBOL[p] ?? p.toUpperCase())
    .join(" ");
}

/** 快捷键设置行:点击进入录制态,按下组合键即保存 */
function HotkeyRow() {
  const [hotkey, setHotkey] = useState("ctrl+cmd+a");
  const [recording, setRecording] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const recRef = useRef(false);
  recRef.current = recording;

  useEffect(() => {
    void invoke<string>("get_hotkey").then(setHotkey);
  }, []);

  useEffect(() => {
    if (!recording) return;
    const onKey = async (e: KeyboardEvent) => {
      e.preventDefault();
      e.stopPropagation();
      if (e.key === "Escape") {
        setRecording(false);
        return;
      }
      const mods: string[] = [];
      if (e.ctrlKey) mods.push("ctrl");
      if (e.altKey) mods.push("alt");
      if (e.shiftKey) mods.push("shift");
      if (e.metaKey) mods.push("cmd");
      const k = e.key.toLowerCase();
      if (["control", "alt", "shift", "meta"].includes(k)) return; // 只按了修饰键
      if (mods.length === 0) return; // 必须带修饰键
      const key = k.length === 1 ? k : k; // 字母/数字/F键等
      const combo = [...mods, key].join("+");
      try {
        await invoke("set_hotkey", { shortcut: combo });
        setHotkey(combo);
        setErr(null);
      } catch (er) {
        setErr(String(er));
      }
      setRecording(false);
    };
    window.addEventListener("keydown", onKey, true);
    return () => window.removeEventListener("keydown", onKey, true);
  }, [recording]);

  return (
    <div className="flex w-full items-center justify-between">
      <span className="text-[13px] text-neutral-600 dark:text-neutral-300">
        截图快捷键
      </span>
      <div className="flex flex-col items-end">
        <button
          onClick={() => setRecording((r) => !r)}
          className="rounded-lg border border-black/10 bg-white px-3 py-1.5 text-[13px] font-medium shadow-sm transition-colors dark:border-white/10 dark:bg-neutral-800"
          style={recording ? { borderColor: "#0A84FF", color: "#0A84FF" } : undefined}
        >
          {recording ? "按下新组合键…" : prettyHotkey(hotkey)}
        </button>
        {err && <span className="mt-1 text-xs text-red-500">{err}</span>}
      </div>
    </div>
  );
}

function AutostartRow() {
  const [on, setOn] = useState(false);
  useEffect(() => {
    void isEnabled().then(setOn).catch(() => {});
  }, []);
  const toggle = async () => {
    try {
      if (on) await disable();
      else await enable();
      setOn(!on);
    } catch (e) {
      console.error(e);
    }
  };
  return (
    <div className="flex w-full items-center justify-between">
      <span className="text-[13px] text-neutral-600 dark:text-neutral-300">
        开机自动启动
      </span>
      <button
        onClick={() => void toggle()}
        className="relative h-6 w-10 rounded-full transition-colors"
        style={{ background: on ? "#34C759" : "rgba(120,120,128,0.32)" }}
      >
        <span
          className="absolute top-0.5 h-5 w-5 rounded-full bg-white shadow transition-all"
          style={{ left: on ? 18 : 2 }}
        />
      </button>
    </div>
  );
}

function AppMark({ size = 56 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 56 56" fill="none">
      <rect width="56" height="56" rx="13" fill="url(#g)" />
      <defs>
        <linearGradient id="g" x1="0" y1="0" x2="56" y2="56">
          <stop stopColor="#3B9DFF" />
          <stop offset="1" stopColor="#0A5CDB" />
        </linearGradient>
      </defs>
      <path
        d="M17 22v-3.5a1.5 1.5 0 011.5-1.5H22M34 17h3.5a1.5 1.5 0 011.5 1.5V22M39 34v3.5a1.5 1.5 0 01-1.5 1.5H34M22 39h-3.5a1.5 1.5 0 01-1.5-1.5V34"
        stroke="white"
        strokeWidth="3"
        strokeLinecap="round"
      />
      <circle cx="28" cy="28" r="3.2" fill="white" />
    </svg>
  );
}

export default function MainApp() {
  const [perm, setPerm] = useState<Perm>("checking");

  useEffect(() => {
    let timer: number | undefined;
    invoke<boolean>("check_screen_permission_cmd").then((ok) => {
      if (ok) {
        setPerm("granted");
        return;
      }
      setPerm("denied");
      timer = window.setInterval(async () => {
        const now = await invoke<boolean>("check_screen_permission_cmd");
        if (now) {
          setPerm("justGranted");
          window.clearInterval(timer);
        }
      }, 2000);
    });
    return () => window.clearInterval(timer);
  }, []);

  return (
    <div className="flex h-full flex-col items-center overflow-y-auto px-10 pb-8 pt-10 text-neutral-800 dark:text-neutral-100">
      <AppMark />
      <h1 className="mt-4 text-[22px] font-semibold tracking-wide">妙截</h1>
      <p className="mt-1 text-[13px] text-neutral-500 dark:text-neutral-400">
        截屏 · 标注 · 一气呵成
      </p>

      {perm === "checking" && (
        <p className="mt-10 text-sm text-neutral-400">检查权限中…</p>
      )}

      {perm === "granted" && (
        <div className="mt-7 flex w-full max-w-[400px] flex-col items-center">
          <button
            onClick={() => void invoke("capture_now")}
            className="rounded-xl bg-[#0A84FF] px-6 py-2.5 text-[14px] font-medium text-white shadow-sm transition-transform active:scale-95"
          >
            立即截图
          </button>
          <div className="mt-6 w-full space-y-4 rounded-2xl border border-black/5 bg-white p-4 shadow-sm dark:border-white/10 dark:bg-neutral-800/60">
            <HotkeyRow />
            <div className="h-px w-full bg-black/5 dark:bg-white/10" />
            <AutostartRow />
          </div>
          <HistoryGrid />
          <div className="mt-6 space-y-1 text-center text-xs text-neutral-400 dark:text-neutral-500">
            <p>框选后:Enter 复制 · ⌘S 保存到桌面 · 图钉=贴图 · Esc 退出</p>
            <p>取色:框选前按 C 复制光标处色值</p>
            <p>妙截常驻菜单栏,关闭此窗口不会退出</p>
          </div>
        </div>
      )}

      {(perm === "denied" || perm === "justGranted") && (
        <div className="mt-8 w-full max-w-[400px] rounded-2xl border border-black/5 bg-white p-5 shadow-sm dark:border-white/10 dark:bg-neutral-800/60">
          {perm === "denied" ? (
            <>
              <p className="text-[14px] font-medium">需要「屏幕录制」权限</p>
              <p className="mt-1.5 text-[12.5px] leading-relaxed text-neutral-500 dark:text-neutral-400">
                macOS 要求截屏工具获得屏幕录制权限。截图仅保存在本机,妙截不联网、不上传任何内容。
              </p>
              <ol className="mt-3 list-decimal space-y-1 pl-5 text-[12.5px] text-neutral-600 dark:text-neutral-300">
                <li>点击下方按钮打开系统设置</li>
                <li>在「屏幕录制」列表中勾选「妙截」</li>
                <li className="text-neutral-400 dark:text-neutral-500">
                  开发模式下请勾选启动它的终端应用
                </li>
              </ol>
              <button
                onClick={() => void invoke("open_screen_settings")}
                className="mt-4 w-full rounded-xl bg-[#0A84FF] py-2.5 text-[14px] font-medium text-white transition-transform active:scale-[0.98]"
              >
                打开系统设置
              </button>
              <p className="mt-3 text-center text-xs text-neutral-400">
                等待授权中…
              </p>
            </>
          ) : (
            <>
              <p className="text-[14px] font-medium text-green-600 dark:text-green-400">
                ✓ 已获得权限
              </p>
              <p className="mt-1.5 text-[12.5px] text-neutral-500 dark:text-neutral-400">
                重启妙截后生效。
              </p>
              <button
                onClick={() => void invoke("restart_app")}
                className="mt-4 w-full rounded-xl bg-[#0A84FF] py-2.5 text-[14px] font-medium text-white transition-transform active:scale-[0.98]"
              >
                重启妙截
              </button>
            </>
          )}
        </div>
      )}
    </div>
  );
}
