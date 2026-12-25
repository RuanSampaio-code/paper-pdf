import { EditorScreen } from "./editor/EditorScreen.tsx";
import { HomeScreen } from "./home/HomeScreen.tsx";
import { MergeScreen } from "./merge/MergeScreen.tsx";
import { Header } from "./shared/Header.tsx";
import { useRoute } from "./shared/routes.ts";
import { scrollerProps } from "./shared/useVisible.ts";

export function App() {
  const route = useRoute();

  return (
    <div className="flex h-dvh flex-col">
      <Header route={route} />
      <div hidden={route !== "home"} className="min-h-0 flex-1 overflow-y-auto">
        <HomeScreen />
      </div>
      {/* As ferramentas ficam montadas: trocar de tela não perde o trabalho. */}
      <div hidden={route !== "edit"} className="flex min-h-0 flex-1 flex-col">
        <EditorScreen active={route === "edit"} />
      </div>
      <div
        {...scrollerProps}
        hidden={route !== "merge"}
        className="flex min-h-0 flex-1 flex-col overflow-y-auto"
      >
        <MergeScreen active={route === "merge"} />
      </div>
    </div>
  );
}
