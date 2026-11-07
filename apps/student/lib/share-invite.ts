import { copy } from "@campus/shared";

const W = 1080;
const H = 1350;

/** The properties the banner art needs, copied from the live page so they survive being turned into an image. */
const STYLE_PROPS = ["fill", "stroke", "stroke-width", "stroke-linecap", "stroke-linejoin", "stroke-dasharray", "opacity", "font-size", "font-weight", "text-anchor"];

/**
 * Turns the banner theme that's on screen into an image, so the invite is drawn on the SAME banner. The
 * art is plain SVG that takes its colours from the page's CSS, and an SVG used as a picture can't see that
 * CSS, so each colour is copied in first. A photo banner is never used (it's a photo of someone), so
 * the caller passes null for those and gets plain coral.
 */
async function bannerAsImage(svg: SVGSVGElement): Promise<HTMLImageElement> {
  const clone = svg.cloneNode(true) as SVGSVGElement;
  const from = [svg, ...Array.from(svg.querySelectorAll("*"))];
  const to = [clone, ...Array.from(clone.querySelectorAll("*"))];
  from.forEach((el, i) => {
    const cs = getComputedStyle(el);
    for (const p of STYLE_PROPS) {
      const v = cs.getPropertyValue(p);
      if (v) (to[i] as SVGElement).style.setProperty(p, v);
    }
  });
  // Fill the card the way the screen does (viewBox 400x600, "slice"): scale to cover, centred.
  const scale = Math.max(W / 400, H / 600);
  clone.setAttribute("xmlns", "http://www.w3.org/2000/svg");
  clone.setAttribute("width", String(400 * scale));
  clone.setAttribute("height", String(600 * scale));
  const markup = new XMLSerializer().serializeToString(clone);
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error("Banner failed to draw"));
    img.src = `data:image/svg+xml;charset=utf-8,${encodeURIComponent(markup)}`;
  });
}

/**
 * Makes the "I'm on Kupeed" picture to share: the logo, those words and the student's FIRST NAME, on their
 * current banner theme. That's all. No photo, no course, no link to their profile, so there's nothing in it
 * that could lead a stranger to them. Colours and the display font come from the app's own theme.
 */
async function drawInvite(firstName: string, banner: SVGSVGElement | null): Promise<Blob> {
  const css = getComputedStyle(document.documentElement);
  const color = (name: string) => css.getPropertyValue(name).trim();
  const display = getComputedStyle(document.body).getPropertyValue("--font-fredoka").trim() || "system-ui";
  await document.fonts.ready;

  const canvas = document.createElement("canvas");
  canvas.width = W;
  canvas.height = H;
  const ctx = canvas.getContext("2d");
  if (!ctx) throw new Error("Canvas not supported");

  ctx.fillStyle = color("--color-coral");
  ctx.fillRect(0, 0, W, H);
  if (banner) {
    try {
      const img = await bannerAsImage(banner);
      const scale = Math.max(W / 400, H / 600);
      ctx.drawImage(img, (W - 400 * scale) / 2, (H - 600 * scale) / 2, 400 * scale, 600 * scale);
    } catch {
      /* plain coral is fine */
    }
  }

  // A cream card keeps the words readable on any banner.
  ctx.fillStyle = color("--color-cream");
  ctx.globalAlpha = 0.94;
  ctx.beginPath();
  ctx.roundRect(100, 230, W - 200, 880, 90);
  ctx.fill();
  ctx.globalAlpha = 1;

  // The logo: the app icon, in a rounded square.
  const logo = await new Promise<HTMLImageElement>((resolve, reject) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error("Logo failed to load"));
    img.src = "/icons/icon-512.png";
  });
  const size = 300;
  const lx = (W - size) / 2;
  const ly = 290;
  ctx.save();
  ctx.beginPath();
  ctx.roundRect(lx, ly, size, size, 72);
  ctx.clip();
  ctx.drawImage(logo, lx, ly, size, size);
  ctx.restore();

  ctx.textAlign = "center";
  ctx.fillStyle = color("--color-ink-fixed");
  ctx.font = `700 108px ${display}`;
  ctx.fillText(copy.profileView.invite.text, W / 2, 740);

  // The first name, shrunk to fit if it's long.
  const name = firstName.trim().slice(0, 40);
  let fontSize = 150;
  ctx.font = `700 ${fontSize}px ${display}`;
  while (ctx.measureText(name).width > W - 280 && fontSize > 48) {
    fontSize -= 6;
    ctx.font = `700 ${fontSize}px ${display}`;
  }
  ctx.fillStyle = color("--color-coral-deep");
  ctx.fillText(name, W / 2, 930);

  return new Promise((resolve, reject) =>
    canvas.toBlob((b) => (b ? resolve(b) : reject(new Error("Could not make the image"))), "image/png"),
  );
}

/**
 * Opens the phone's share sheet with the picture (no link, no profile URL). Where sharing a file isn't
 * supported (most desktops) it downloads the picture instead. Returns "shared", "saved" or "cancelled".
 * `banner` is the on-screen theme banner's <svg>, or null (a photo banner, which is never shared).
 */
export async function shareInvite(firstName: string, banner: SVGSVGElement | null): Promise<"shared" | "saved" | "cancelled"> {
  const blob = await drawInvite(firstName, banner);
  const file = new File([blob], "kupeed-invite.png", { type: "image/png" });

  if (navigator.canShare?.({ files: [file] })) {
    try {
      await navigator.share({ files: [file], text: copy.profileView.invite.text });
      return "shared";
    } catch (e) {
      if ((e as DOMException).name === "AbortError") return "cancelled";
      // fall through to saving it
    }
  }

  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = "kupeed-invite.png";
  a.click();
  window.setTimeout(() => URL.revokeObjectURL(url), 4000);
  return "saved";
}
