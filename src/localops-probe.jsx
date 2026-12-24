import { useLayoutEffect } from "react";
import { useMatch } from "react-router-dom";
import { ObjectType, State } from "./data/constants";
import { getTableHeight } from "./utils/utils";
import {
  useCanvas,
  useDiagram,
  useLayout,
  useSaveState,
  useSelect,
  useSettings,
  useTransform,
  useUndoRedo,
} from "./hooks";
import { clearEditor, createEditorRecord, publishEditor, revisionOf } from "./localops-observer";

const PANELS = {
  1: "tables",
  2: "links",
  3: "areas",
  4: "notes",
  5: "types",
  6: "enums",
};

export default function LocalOpsProbe({ armed = false, tool = "select" }) {
  const isTemplate = useMatch("/editor/templates/:id");
  const { tables, relationships, database } = useDiagram();
  const { transform } = useTransform();
  const {
    canvas: { viewBox },
  } = useCanvas();
  const { selectedElement, bulkSelectedElements } = useSelect();
  const { layout } = useLayout();
  const { settings } = useSettings();
  const { saveState } = useSaveState();
  const { undoStack } = useUndoRedo();

  useLayoutEffect(() => {
    if (window.__LOCALOPS_EDITOR__?.id !== "fe-drawdb") return;
    const selected = [];
    if (
      selectedElement.element === ObjectType.TABLE &&
      selectedElement.id !== -1 &&
      selectedElement.id !== null
    ) {
      selected.push({ kind: "o", id: selectedElement.id });
    }
    if (
      selectedElement.element === ObjectType.RELATIONSHIP &&
      selectedElement.id !== -1 &&
      selectedElement.id !== null
    ) {
      selected.push({ kind: "r", id: selectedElement.id });
    }
    for (const item of bulkSelectedElements || []) {
      if (item.type === ObjectType.TABLE) selected.push({ kind: "o", id: item.id });
      if (item.type === ObjectType.RELATIONSHIP) selected.push({ kind: "r", id: item.id });
    }
    const panel = !layout.sidebar
      ? "closed"
      : layout.dbmlEditor
        ? "code"
        : PANELS[selectedElement.currentTab] || "tables";
    const persisted = saveState === State.SAVED;
    const dirty =
      !persisted &&
      (undoStack.length > 0 || saveState === State.SAVING || saveState === State.ERROR);
    const record = createEditorRecord({
        route: isTemplate ? "template" : "editor",
        pending: !armed || saveState === State.FAILED_TO_LOAD,
        database,
        display: settings,
        tool,
        tables: tables.map((table) => ({
          id: table.id,
          x: table.x,
          y: table.y,
          width: settings.tableWidth,
          height: getTableHeight(table, settings.tableWidth, settings.showComments),
          hidden: Boolean(table.hidden),
        })),
        links: relationships.map((link) => ({
          id: link.id,
          startId: link.startTableId,
          endId: link.endTableId,
        })),
        selected,
        viewBox: {
          x: viewBox.x,
          y: viewBox.y,
          width: viewBox.width,
          height: viewBox.height,
        },
        panel,
        zoom: transform.zoom,
        panX: transform.pan.x,
        panY: transform.pan.y,
        mode: settings.mode,
        readOnly: Boolean(layout.readOnly),
        dirty,
        persisted,
        source: isTemplate ? "template" : persisted ? "saved" : tables.length ? "session" : "empty",
      });
    publishEditor(record);
    document.getElementById("diagram")?.setAttribute("data-lo-drawn", revisionOf(record));
    window.LocalOpsModule?.changed?.();
    return () => {
      document.getElementById("diagram")?.removeAttribute("data-lo-drawn");
      clearEditor();
    };
  }, [
    armed,
    database,
    tool,
    isTemplate,
    tables,
    relationships,
    transform,
    viewBox,
    selectedElement,
    bulkSelectedElements,
    layout,
    settings,
    saveState,
    undoStack.length,
  ]);

  return null;
}
