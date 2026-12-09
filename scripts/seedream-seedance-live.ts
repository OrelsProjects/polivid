/**
 * Live check that Seedance films a face made by Seedream. Spends real money on OpenRouter:
 * one Seedream 5.5 still (about $0.04 with one reference) and one 4 second Seedance 2.5 clip at
 * 480p (about $0.41). Nothing touches the database or S3.
 *
 *   SEEDREAM_LIVE=1 npm run live:seedream -- path/to/reference.jpg [out-dir]
 *
 * 1. Makes a 9:16 Seedream 5.5 still of the person in the reference picture.
 * 2. Hashes the bytes Seedream returned and sends exactly those bytes to Seedance as the first frame.
 * 3. Fails if Seedance refuses the face. Writes the still and the clip to out-dir.
 */
import { mkdir, readFile, writeFile } from "node:fs/promises";
import path from "node:path";
import { createImageAdapter } from "@/lib/production/adapters/images";
import { seedanceVerdict, sha256Hex } from "@/lib/images/provenance";
import { toDataUrl } from "@/lib/storage/s3";
import { renderFootage } from "@/lib/video/footage";
import { isSeedanceFaceRefusal } from "@/lib/video/seedance-guard";

const mimeFor = (file: string) =>
  /\.png$/i.test(file) ? "image/png" : /\.webp$/i.test(file) ? "image/webp" : "image/jpeg";

async function main() {
  if (process.env.SEEDREAM_LIVE !== "1") {
    console.error("This spends about $0.45 on OpenRouter. Run it with SEEDREAM_LIVE=1 to go ahead.");
    process.exit(1);
  }
  const reference = process.argv[2];
  if (!reference) {
    console.error("Pass a reference picture of a person: SEEDREAM_LIVE=1 npm run live:seedream -- face.jpg");
    process.exit(1);
  }
  const outDir = path.resolve(process.argv[3] ?? "seedream-live-out");
  await mkdir(outDir, { recursive: true });

  console.log("1. Seedream 5.5 still, 9:16, one reference picture…");
  const still = await createImageAdapter().submit(
    {
      modelId: "bytedance-seed/seedream-5-5",
      prompt:
        "A photo of the person in the reference picture, exactly as they look there, standing in a sunny park, waist up, facing the camera. No text, no watermark.",
      format: "9:16",
      refs: [{ role: "subject_ref", bytes: new Uint8Array(await readFile(reference)), mime: mimeFor(reference) }],
      timeoutMs: 180_000,
    },
    crypto.randomUUID(),
  );
  const output = still.outputs[0];
  if (!output?.bytes?.byteLength) throw new Error(still.error ?? "Seedream returned no picture.");
  const hash = sha256Hex(output.bytes);
  const stillFile = path.join(outDir, `still.${output.mime === "image/jpeg" ? "jpg" : "png"}`);
  await writeFile(stillFile, output.bytes);
  console.log(`   ${output.mime}, ${output.bytes.byteLength} bytes, sha256 ${hash}, $${still.usage.usd}`);

  // The same check the app runs before sending: Seedream, under 30 days, hash unchanged.
  const verdict = seedanceVerdict({ generator: "seedream-5-5", sha256: hash, createdAt: new Date() }, output.bytes);
  if (!verdict.ok) throw new Error(`The guard refused the still: ${verdict.reason}`);

  console.log("2. Seedance 2.5, 4 s at 480p, starting on that still…");
  try {
    const clip = await renderFootage({
      prompt: "The person smiles and waves at the camera. The camera holds still.",
      format: "9:16",
      length: 4,
      model: "bytedance/seedance-2.5",
      resolution: "480p",
      imageDataUrl: toDataUrl(output.bytes, output.mime),
      generateAudio: false,
    });
    const clipFile = path.join(outDir, "clip.mp4");
    await writeFile(clipFile, clip.bytes);
    console.log(`   Seedance accepted the face. ${clip.bytes.byteLength} bytes, ${clip.durationSec}s.`);
    console.log(`\nWrote ${stillFile} and ${clipFile}`);
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    if (isSeedanceFaceRefusal(message)) throw new Error(`Seedance refused the Seedream face: ${message}`);
    throw error;
  }
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
