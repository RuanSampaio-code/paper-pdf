import { useEffect, useState } from "react";

export type Route = "home" | "edit" | "merge";

export const hashes: Record<Route, string> = {
  home: "#/",
  edit: "#/editar",
  merge: "#/mesclar",
};

const titles: Record<Route, string> = {
  home: "PaperPDF",
  edit: "Editar PDF | PaperPDF",
  merge: "Mesclar PDF | PaperPDF",
};

/** Endereço desconhecido cai na página inicial. */
function currentRoute(): Route {
  if (location.hash === hashes.edit) return "edit";
  if (location.hash === hashes.merge) return "merge";
  return "home";
}

export function useRoute(): Route {
  const [route, setRoute] = useState(currentRoute);
  useEffect(() => {
    const update = () => setRoute(currentRoute());
    addEventListener("hashchange", update);
    return () => removeEventListener("hashchange", update);
  }, []);
  useEffect(() => {
    document.title = titles[route];
  }, [route]);
  return route;
}
