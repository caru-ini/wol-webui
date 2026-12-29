export type ShapeKind = "pentagon" | "square" | "circle" | "triangle";

const PATHS: Record<ShapeKind, string> = {
  pentagon:
    "M46.108 10.7075C48.4497 9.0872 51.5503 9.0872 53.8921 10.7075L91.286 36.5821C93.801 38.3224 94.8551 41.5208 93.8675 44.4155L79.7232 85.8742C78.7783 88.6439 76.1761 90.5057 73.2496 90.5057H26.7504C23.8239 90.5057 21.2217 88.6439 20.2768 85.8742L6.1325 44.4155C5.1449 41.5208 6.199 38.3224 8.714 36.5821L46.108 10.7075Z",
  square:
    "M26 10H74A16 16 0 0 1 90 26V74A16 16 0 0 1 74 90H26A16 16 0 0 1 10 74V26A16 16 0 0 1 26 10Z",
  circle: "M50 6A44 44 0 1 1 50 94A44 44 0 1 1 50 6Z",
  triangle:
    "M60.428 12.6469L94.9756 73.5168C97.0826 77.2294 97.0575 81.7801 94.9102 85.4687C92.7618 89.1572 88.816 91.4255 84.5486 91.4255H15.4514C11.184 91.4255 7.23821 89.1572 5.08982 85.4687C2.94252 81.7801 2.91745 77.2294 5.02442 73.5168L39.572 12.6469C41.7029 8.894 45.6847 6.57448 50 6.57448C54.3153 6.57448 58.2971 8.894 60.428 12.6469Z",
};

type ShapeProps = {
  kind: ShapeKind;
  className?: string;
};

/** One of the four shapes of caru.moe, in the current text colour. */
export function Shape({ kind, className }: ShapeProps) {
  return (
    <svg viewBox="0 0 100 100" aria-hidden className={className}>
      <path d={PATHS[kind]} fill="currentColor" />
    </svg>
  );
}
