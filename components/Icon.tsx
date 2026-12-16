// index.html の先頭にあるアイコン定義(#i-名前)を呼び出す部品
export function Icon({ name, fill = false }: { name: string; fill?: boolean }) {
  return (
    <svg className={"ic" + (fill ? " fill" : "")} aria-hidden="true">
      <use href={"#i-" + name} />
    </svg>
  );
}
