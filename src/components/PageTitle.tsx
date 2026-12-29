export function PageTitle({title, caption}: { eyebrow?: string; title: string; caption?: string }) {
  return <header className="page-title"><h1>{title}</h1>{caption && <p>{caption}</p>}</header>;
}
