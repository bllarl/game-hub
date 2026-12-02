import { onRequestPost as __api_brainstorm_game_ts_onRequestPost } from "C:\\workspaces\\gamehub\\game-hub\\functions\\api\\brainstorm-game.ts"
import { onRequestPost as __api_evaluate_isim_sehir_ts_onRequestPost } from "C:\\workspaces\\gamehub\\game-hub\\functions\\api\\evaluate-isim-sehir.ts"
import { onRequestPost as __api_generate_ts_onRequestPost } from "C:\\workspaces\\gamehub\\game-hub\\functions\\api\\generate.ts"
import { onRequestPost as __api_submit_game_idea_ts_onRequestPost } from "C:\\workspaces\\gamehub\\game-hub\\functions\\api\\submit-game-idea.ts"
import { onRequestGet as __api_time_ts_onRequestGet } from "C:\\workspaces\\gamehub\\game-hub\\functions\\api\\time.ts"

export const routes = [
    {
      routePath: "/api/brainstorm-game",
      mountPath: "/api",
      method: "POST",
      middlewares: [],
      modules: [__api_brainstorm_game_ts_onRequestPost],
    },
  {
      routePath: "/api/evaluate-isim-sehir",
      mountPath: "/api",
      method: "POST",
      middlewares: [],
      modules: [__api_evaluate_isim_sehir_ts_onRequestPost],
    },
  {
      routePath: "/api/generate",
      mountPath: "/api",
      method: "POST",
      middlewares: [],
      modules: [__api_generate_ts_onRequestPost],
    },
  {
      routePath: "/api/submit-game-idea",
      mountPath: "/api",
      method: "POST",
      middlewares: [],
      modules: [__api_submit_game_idea_ts_onRequestPost],
    },
  {
      routePath: "/api/time",
      mountPath: "/api",
      method: "GET",
      middlewares: [],
      modules: [__api_time_ts_onRequestGet],
    },
  ]