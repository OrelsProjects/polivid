import Image from "next/image";
import Link from "next/link";
import { cn } from "@/lib/utils";
import { PRIMARY_MODES, type VideoModeId } from "@/lib/video/modes";

/** The picture on each card. A primary mode without one falls back to its tint. */
const PICTURES: Partial<Record<VideoModeId, string>> = {
  ugc: "/presets/photography.png",
  avatar: "/presets/realist.png",
  skit: "/presets/retro-cartoon.png",
};

/**
 * The things PoliVid makes first: one large card each, straight to its form.
 * The home screen and the Create chooser both show this, so they always match the top bar.
 */
export function PrimaryModeCards({ className }: { className?: string }) {
  return (
    <ul className={cn("grid gap-4 sm:grid-cols-2 lg:grid-cols-4", className)}>
      {PRIMARY_MODES.map((mode) => {
        const Icon = mode.icon;
        const picture = PICTURES[mode.id];
        return (
          <li key={mode.id}>
            <Link
              href={`/create/${mode.id}`}
              className="group flex h-full flex-col overflow-hidden rounded-[20px] border border-border bg-card transition-colors hover:border-input hover:bg-muted"
            >
              <span className={cn("relative block aspect-[4/3] overflow-hidden bg-gradient-to-br", mode.tint)}>
                {picture ? (
                  <Image
                    src={picture}
                    alt=""
                    fill
                    sizes="(min-width: 1024px) 25vw, (min-width: 640px) 50vw, 100vw"
                    className="object-cover transition-transform duration-500 group-hover:scale-[1.03]"
                  />
                ) : null}
                <span className="absolute right-3 bottom-3 grid size-10 place-items-center rounded-xl bg-background/85 text-foreground">
                  <Icon className="size-5" aria-hidden />
                </span>
              </span>
              <span className="flex flex-col gap-1 p-4">
                <span className="text-lg font-semibold">{mode.title}</span>
                <span className="text-sm text-muted-foreground">{mode.description}</span>
              </span>
            </Link>
          </li>
        );
      })}
    </ul>
  );
}
