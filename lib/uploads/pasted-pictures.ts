/**
 * Reads pictures out of a paste. Pasting a screenshot, a copied image, or a picture file into a
 * text box next to an upload button uploads it there, the same way picking the file would.
 * No DOM types are needed beyond the clipboard's own shape, so this can be tested directly.
 */

/** The picture types the upload route takes. */
export const PASTE_PICTURE_TYPES: readonly string[] = ["image/jpeg", "image/png", "image/webp"];

/** Marks an element whose pastes go to the upload inside it. A `<form>` counts without the mark. */
export const PASTE_SCOPE_ATTRIBUTE = "data-paste-scope";
export const PASTE_SCOPE_SELECTOR = `form, [${PASTE_SCOPE_ATTRIBUTE}]`;

type FileLike = { type: string };

export interface ClipboardLike<F extends FileLike = File> {
  files?: ArrayLike<F> | null;
  items?: ArrayLike<{ kind: string; type: string; getAsFile(): F | null }> | null;
  getData?(format: string): string;
}

export interface PastedPictures<F extends FileLike = File> {
  /** Pictures to upload, in the order they were copied. */
  files: F[];
  /** The paste held a picture, but of a type that can't be uploaded (a GIF, a TIFF, a HEIC photo). */
  unsupported: boolean;
}

/**
 * The pictures in a paste, or none when the paste is really text.
 *
 * Text copied from a document or a spreadsheet often carries a picture of itself next to the
 * text. That is pasted as text: it is recognised by having both plain text and formatted text.
 * A picture copied from a web page has formatted text only, and a file copied from a folder has
 * only its name as plain text, so both of those are pictures.
 */
export const pastedPictures = <F extends FileLike = File>(clipboard: ClipboardLike<F> | null | undefined): PastedPictures<F> => {
  const none: PastedPictures<F> = { files: [], unsupported: false };
  if (!clipboard) return none;
  const plain = clipboard.getData?.("text/plain")?.trim() ?? "";
  const rich = clipboard.getData?.("text/html")?.trim() ?? "";
  if (plain && rich) return none;
  const listed = Array.from(clipboard.files ?? []);
  const candidates = listed.length
    ? listed
    : Array.from(clipboard.items ?? [])
        .filter((item) => item.kind === "file")
        .map((item) => item.getAsFile())
        .filter((file): file is F => file !== null);
  const pictures = candidates.filter((file) => file.type.startsWith("image/"));
  const files = pictures.filter((file) => PASTE_PICTURE_TYPES.includes(file.type));
  return { files, unsupported: pictures.length > 0 && files.length === 0 };
};
