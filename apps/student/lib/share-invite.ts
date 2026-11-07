import { APP_NAME, copy } from "@campus/shared";

/**
 * Makes the "I'm on Kupeed" picture to share: the logo, those words and the student's FIRST NAME.
 * That's all. No photo, no course, no link to their profile, so there's nothing in it that could
 * lead a stranger to them. Colours and the display font come from the app's own theme variables.
 */
async function drawInvite(firstName: string): Promise<Blob> {
  const css = getComputedStyle(document.documentElement);
  const color = (name: string) => css.getPropertyValue(name).trim();
  const display = getComputedStyle(document.body).getPropertyValue("--font-fredoka").trim() || "system-ui";
  await document.fonts.ready;

  const W = 1080;
  const H = 1350;
  const canvas = document.createElement("canvas");
  canvas.width = W;
  canvas.height = H;
  const ctx = canvas.getContext("2d");
  if (!ctx) throw new Error("Canvas not supported");

  ctx.fillStyle = color("--color-coral");
  ctx.fillRect(0, 0, W, H);

  // A few soft circles for a bit of life.
  ctx.fillStyle = color("--color-sunny");
  ctx.globalAlpha = 0.9;
  ctx.beginPath(); ctx.arc(W - 120, 160, 150, 0, Math.PI * 2); ctx.fill();
  ctx.fillStyle = color("--color-mint");
  ctx.beginPath(); ctx.arc(120, H - 150, 190, 0, Math.PI * 2); ctx.fill();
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
  const ly = 250;
  ctx.save();
  ctx.beginPath();
  ctx.roundRect(lx, ly, size, size, 72);
  ctx.clip();
  ctx.drawImage(logo, lx, ly, size, size);
  ctx.restore();

  ctx.textAlign = "center";
  ctx.fillStyle = color("--color-ink-fixed");
  ctx.font = `700 112px ${display}`;
  ctx.fillText(copy.profileView.invite.text, W / 2, 700);

  // The first name, shrunk to fit if it's long.
  const name = firstName.trim().slice(0, 40);
  let fontSize = 150;
  ctx.font = `700 ${fontSize}px ${display}`;
  while (ctx.measureText(name).width > W - 160 && fontSize > 48) {
    fontSize -= 6;
    ctx.font = `700 ${fontSize}px ${display}`;
  }
  ctx.fillStyle = color("--color-cream");
  ctx.fillText(name, W / 2, 880);

  ctx.fillStyle = color("--color-ink-fixed");
  ctx.font = `600 52px ${display}`;
  ctx.fillText(APP_NAME, W / 2, H - 110);

  return new Promise((resolve, reject) =>
    canvas.toBlob((b) => (b ? resolve(b) : reject(new Error("Could not make the image"))), "image/png"),
  );
}

/**
 * Opens the phone's share sheet with the picture (no link, no profile URL). Where sharing a file isn't
 * supported (most desktops) it downloads the picture instead. Returns "shared", "saved" or "cancelled".
 */
export async function shareInvite(firstName: string): Promise<"shared" | "saved" | "cancelled"> {
  const blob = await drawInvite(firstName);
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
