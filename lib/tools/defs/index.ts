import { accountTools } from "./account";
import { askTools } from "./ask";
import { assetTools } from "./assets";
import { catalogTools } from "./catalog";
import { characterTools } from "./characters";
import { moreEditTools, timelineEditTools } from "./edit";
import { editorTools } from "./editor";
import { jobTools } from "./jobs";
import { libraryTools } from "./library";
import { layoutTools, makeTools } from "./make";
import { manageTools } from "./manage";
import { navigateTools } from "./navigate";
import { planTools } from "./plan";
import { productionTools } from "./production";
import { projectTools } from "./projects";

/** Every tool, including legacy ones. Order is the catalog order. */
export const TOOL_DEFS = [
  ...makeTools,
  ...layoutTools,
  ...planTools,
  ...productionTools,
  ...assetTools,
  ...characterTools,
  ...catalogTools,
  ...libraryTools,
  ...jobTools,
  ...editorTools,
  ...timelineEditTools,
  ...moreEditTools,
  ...manageTools,
  ...accountTools,
  ...projectTools,
  ...navigateTools,
  ...askTools,
];
