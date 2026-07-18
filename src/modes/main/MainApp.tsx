import { useEffect, useState } from "react";
import { invoke } from "@tauri-apps/api/core";

type Perm = "checking" | "denied" | "granted" | "justGranted";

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

function Key({ children }: { children: string }) {
  return (
    <span className="inline-flex h-9 min-w-9 items-center justify-center rounded-lg border border-black/10 bg-white px-2 text-[15px] font-medium text-neutral-700 shadow-sm dark:border-white/10 dark:bg-neutral-800 dark:text-neutral-200">
      {children}
    </span>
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
    <div className="flex h-full flex-col items-center justify-center px-10 text-neutral-800 dark:text-neutral-100">
      <AppMark />
      <h1 className="mt-4 text-[22px] font-semibold tracking-wide">妙截</h1>
      <p className="mt-1 text-[13px] text-neutral-500 dark:text-neutral-400">
        截屏 · 标注 · 一气呵成
      </p>

      {perm === "checking" && (
        <p className="mt-10 text-sm text-neutral-400">检查权限中…</p>
      )}

      {perm === "granted" && (
        <div className="mt-8 flex w-full flex-col items-center">
          <div className="flex items-center gap-1.5">
            <Key>⌃</Key>
            <Key>⌘</Key>
            <Key>A</Key>
          </div>
          <p className="mt-3 text-[13px] text-neutral-500 dark:text-neutral-400">
            随时按下快捷键开始截图
          </p>
          <button
            onClick={() => void invoke("capture_now")}
            className="mt-6 rounded-xl bg-[#0A84FF] px-6 py-2.5 text-[14px] font-medium text-white shadow-sm transition-transform active:scale-95"
          >
            立即截图
          </button>
          <div className="mt-8 space-y-1 text-center text-xs text-neutral-400 dark:text-neutral-500">
            <p>框选后:Enter 复制 · ⌘S 保存到桌面 · Esc 退出</p>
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
