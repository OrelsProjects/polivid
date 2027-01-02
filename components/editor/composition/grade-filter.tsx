import type { Grade } from "@/lib/editor/effects";

/** The color curves and screen removal of one clip. CSS filters can't do either. */
export function GradeFilter({ id, grade }: { id: string; grade: Grade }) {
  return (
    <svg width={0} height={0} style={{ position: "absolute" }} aria-hidden>
      <filter id={id} colorInterpolationFilters="sRGB" x="0" y="0" width="1" height="1">
        {grade.key ? <feColorMatrix type="matrix" values={grade.key} /> : null}
        {grade.curves ? (
          <feComponentTransfer>
            <feFuncR type="table" tableValues={grade.curves[0]} />
            <feFuncG type="table" tableValues={grade.curves[1]} />
            <feFuncB type="table" tableValues={grade.curves[2]} />
          </feComponentTransfer>
        ) : null}
      </filter>
    </svg>
  );
}
