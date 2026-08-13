// Lightweight user-agent parsing for login audit info (browser / device / OS).

export interface DeviceInfo {
  browser: string;
  device: string;
  os: string;
}

export function getDeviceInfo(): DeviceInfo {
  const ua = typeof navigator !== "undefined" ? navigator.userAgent : "";
  return {
    browser: detectBrowser(ua),
    device: detectDevice(ua),
    os: detectOS(ua),
  };
}

function version(ua: string, re: RegExp) {
  const m = ua.match(re);
  return m?.[1] ? ` ${m[1].split(".")[0]}` : "";
}

function detectBrowser(ua: string): string {
  if (/Edg\//i.test(ua)) return `Microsoft Edge${version(ua, /Edg\/([\d.]+)/)}`;
  if (/OPR\/|Opera/i.test(ua)) return `Opera${version(ua, /OPR\/([\d.]+)/)}`;
  if (/SamsungBrowser/i.test(ua))
    return `Samsung Internet${version(ua, /SamsungBrowser\/([\d.]+)/)}`;
  if (/Firefox\//i.test(ua))
    return `Firefox${version(ua, /Firefox\/([\d.]+)/)}`;
  if (/CriOS\//i.test(ua))
    return `Chrome (iOS)${version(ua, /CriOS\/([\d.]+)/)}`;
  if (/Chrome\//i.test(ua)) return `Chrome${version(ua, /Chrome\/([\d.]+)/)}`;
  if (/Safari\//i.test(ua) && /Version\//i.test(ua))
    return `Safari${version(ua, /Version\/([\d.]+)/)}`;
  return "Unknown browser";
}

function detectOS(ua: string): string {
  if (/Windows NT 10/i.test(ua)) return "Windows 10/11";
  if (/Windows NT/i.test(ua)) return "Windows";
  if (/Android/i.test(ua)) return `Android${version(ua, /Android ([\d.]+)/)}`;
  if (/iPhone|iPad|iPod/i.test(ua))
    return `iOS${version(ua, /OS ([\d_]+)/).replace(/_/g, ".")}`;
  if (/Mac OS X/i.test(ua)) return "macOS";
  if (/CrOS/i.test(ua)) return "ChromeOS";
  if (/Linux/i.test(ua)) return "Linux";
  return "Unknown OS";
}

function detectDevice(ua: string): string {
  if (/iPad/i.test(ua)) return "iPad (Tablet)";
  if (/iPhone/i.test(ua)) return "iPhone (Mobile)";
  if (/Android/i.test(ua)) {
    const model = ua.match(/;\s?([^;)]+)\s+Build\//i)?.[1]?.trim();
    const kind = /Mobile/i.test(ua) ? "Mobile" : "Tablet";
    return model ? `${model} (${kind})` : `Android ${kind}`;
  }
  if (/Windows|Macintosh|CrOS|Linux/i.test(ua)) return "Desktop / Laptop";
  return "Unknown device";
}
