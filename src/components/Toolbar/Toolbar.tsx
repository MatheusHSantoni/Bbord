import { Fragment, useEffect, useEffectEvent, useRef, useState } from "react";
import pencilIcon from "../../assets/pencil.svg";
import markerIcon from "../../assets/marker.svg";
import ColorPalette, { useRecentColors } from "./ColorPalette";
import type { NotePatch, StickyNote } from "../../utils/stickyNotes";
import {
  DEFAULT_DRAWING_COLOR, DEFAULT_FILL, DEFAULT_FONT_SIZE, FONTS, FONT_SIZES,
  IMAGE_TYPES, MAX_STROKE_WIDTH, type ElementStyle, type FreehandTool, type NoteShape, type Shape, type Tool,
} from "../../types/shapes";
import "./editorGuide.css";
import "./canvasTools.css";

type ToolConfig = { label: string; key: string; primary?: boolean } &
  ({ path: string; image?: never } | { image: string; path?: never });

const TOOL_CONFIG: Record<Tool, ToolConfig> = {
  select: { label: "Selecionar", key: "V", primary: true, path: "m5 3 14 9-7 1.5L9 20 5 3Z" },
  hand: { label: "Mão", key: "H", primary: true,
    path: "M7 13V5a1.5 1.5 0 0 1 3 0v6-8a1.5 1.5 0 0 1 3 0v8-6a1.5 1.5 0 0 1 3 0v7-4a1.5 1.5 0 0 1 3 0v7a7 7 0 0 1-12.5 4L2 12a1.7 1.7 0 0 1 2.7-2L7 13Z" },
  rectangle: { label: "Retângulo", key: "S", path: "M3 6h18v12H3z" },
  diamond: { label: "Losango", key: "D", path: "M12 2 22 12 12 22 2 12Z" },
  circle: { label: "Círculo", key: "C", path: "M20 12a8 8 0 1 1-16 0 8 8 0 0 1 16 0Z" },
  arrow: { label: "Seta", key: "A", path: "M4 19 20 5m-8 0h8v8" },
  line: { label: "Linha", key: "L", path: "M4 20 20 4" },
  pencil: { label: "Lápis", key: "P", primary: true, image: pencilIcon },
  marker: { label: "Marca-texto", key: "M", image: markerIcon },
  erase: { label: "Borracha", key: "B",
    path: "m3.5 13.5 9.7-9.7a2 2 0 0 1 2.8 0l4.2 4.2a2 2 0 0 1 0 2.8L11 20H8l-4.5-3.7a2 2 0 0 1 0-2.8ZM8 9l8 8m-5 3h10" },
  text: { label: "Texto", key: "T", primary: true, path: "M5 6V4h14v2M12 4v16m-4 0h8" },
  sticky: { label: "Nota adesiva", key: "N", path: "M3 3h18v11l-7 7H3zM14 21v-7h7M7 8h10M7 12h4" },
};

const TOOLS = (Object.keys(TOOL_CONFIG) as Tool[]).map(id => ({ id, ...TOOL_CONFIG[id] }));
const EXTRA_TOOLS = TOOLS.filter(({ primary }) => !primary);
const DOCK_TOOLS = [...TOOLS.filter(({ id }) => id !== "erase"), { id: "erase" as const, ...TOOL_CONFIG.erase }];

function normalizeSearch(value: string) {
  return value.trim().toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "");
}

function ImageIcon() {
  return (
    <svg aria-hidden="true" width="16" height="16" viewBox="0 0 24 24"
      fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round">
      <rect x="3" y="4" width="18" height="16" rx="2" />
      <path d="m3 17 5-5 4 4 3-3 6 6" />
      <circle cx="16" cy="9" r="1.5" />
    </svg>
  );
}

function ToolIcon({ tool }: { tool: Tool }) {
  const { image, path } = TOOL_CONFIG[tool];
  if (image) {
    return <img className="tool-icon" src={image} alt="" width={20} height={20} />;
  }

  return (
    <svg className="tool-icon" aria-hidden="true" viewBox="0 0 24 24" fill="none"
      stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
      <path d={path} />
    </svg>
  );
}

const NOTE_FORMATS: readonly [NoteShape, string, string][] = [
  ["rect", "Retângulo", "M4 5h16v14H4z"],
  ["rounded", "Arredondado", "M9 5h6a5 5 0 0 1 5 5v4a5 5 0 0 1-5 5H9a5 5 0 0 1-5-5v-4a5 5 0 0 1 5-5z"],
  ["oval", "Oval", "M12 5c4.4 0 8 3.1 8 7s-3.6 7-8 7-8-3.1-8-7 3.6-7 8-7z"],
  ["bubble", "Balão", "M6 4h12a2 2 0 0 1 2 2v9a2 2 0 0 1-2 2h-7l-4 4v-4H6a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2z"],
];

type ToolbarProps = {
  note?: StickyNote;
  onNoteChange: (patch: NotePatch) => void;
  onDuplicate: () => void;
  eraseWhole: boolean;
  onEraseWhole: (value: boolean) => void;
  recognizeShapes: boolean;
  onRecognizeShapes: (value: boolean) => void;
  activeTool: Tool;
  strokeWidth?: number;
  onToolChange: (tool: Tool) => void;
  disabled: boolean;
  style?: ElementStyle;
  mixedColors?: boolean;
  styleType: Tool | Shape["type"];
  onImportImage: (file: File) => void;
  importing: boolean;
  onStyleChange: (patch: ElementStyle) => void;
  onStrokeWidthChange: (tool: FreehandTool | "erase", width: number) => void;
  onDelete?: () => void;
  onUndo?: () => void;
  onRedo?: () => void;
};

const NOTE_COLORS = {
  Amarelo: "#ffeb95", Verde: "#baf2d8", Azul: "#badcff", Rosa: "#ffc7da", Lilás: "#ded0ff",
};

const SHORTCUT_GROUPS = [
  {
    title: "Navegação e edição",
    items: [
      ["Mover o quadro", "Ctrl + arrastar"],
      ["Adicionar ou remover da seleção", "Shift + clique"],
      ["Ajustar espessura do lápis ou marca-texto", "+ / −"],
      ["Desfazer última edição", "Ctrl + Z"],
      ["Refazer edição desfeita", "Ctrl + Y"],
      ["Copiar seleção", "Ctrl + C"],
      ["Colar elementos", "Ctrl + V"],
      ["Apagar seleção", "Delete"],
    ],
  },
  {
    title: "Edição de texto",
    items: [
      ["Confirmar texto", "Enter"],
      ["Lista numerada", "Ctrl + Shift + 7"],
      ["Lista com marcadores", "Ctrl + Shift + 8"],
      ["Lista de verificação", "Ctrl + Shift + 9"],
      ["Quebrar linha no texto", "Shift + Enter"],
      ["Alternar negrito", "Ctrl + B"],
      ["Cancelar texto", "Esc"],
    ],
  },
];

function isStrokeTool(tool: Tool): tool is FreehandTool | "erase" {
  return tool === "pencil" || tool === "marker" || tool === "erase";
}

function closeDetails(element: HTMLElement) {
  const details = element.closest("details");
  if (!details) return;
  details.open = false;
  details.querySelector("summary")?.focus();
}

function ShortcutMenu({ activeTool, disabled, onToolChange }: Pick<ToolbarProps, "activeTool" | "disabled" | "onToolChange">) {
  return (
    <details className="shortcuts">
      <summary title="Atalhos">
        Atalhos
        <svg className="mobile-shortcuts-icon" aria-hidden="true" viewBox="0 0 24 24" fill="none"
          stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round">
          <rect x="2.5" y="5.5" width="19" height="13" rx="2" />
          <path d="M6.5 9.5h.5m4.75 0h.5m4.75 0h.5m-11 4H7m10 0h.5m-7 1h3" />
        </svg>
      </summary>
      <dl className="shortcut-list">
        <div className="shortcut-category"><dt>Ferramentas</dt><dd /></div>
        <div><dt>Buscar ferramenta</dt><dd>/</dd></div>
        <div><dt>Modo foco</dt><dd>F</dd></div>
        {TOOLS.map(({ id, label, key }) => (
          <div key={id}>
            <dt>
              <button type="button" disabled={disabled} aria-pressed={activeTool === id}
                aria-keyshortcuts={`Alt+${key}`} onClick={event => {
                  onToolChange(id);
                  closeDetails(event.currentTarget);
                }}>
                <ToolIcon tool={id} />{label}
              </button>
            </dt>
            <dd><kbd>Alt + {key}</kbd></dd>
          </div>
        ))}
        {SHORTCUT_GROUPS.map(({ title, items }) => (
          <Fragment key={title}>
            <div className="shortcut-category shortcut-divider"><dt>{title}</dt><dd /></div>
            {items.map(([label, key]) => <div key={label}><dt>{label}</dt><dd><kbd>{key}</kbd></dd></div>)}
          </Fragment>
        ))}
      </dl>
    </details>
  );
}

function NoteOptions({ note, disabled, onNoteChange, onDuplicate }: Pick<ToolbarProps, "note" | "disabled" | "onNoteChange" | "onDuplicate">) {
  const [expandedNote, setExpandedNote] = useState<string>();
  if (!note || disabled) return null;
  const expanded = expandedNote === note.paper.id;

  return (
    <>
      <button type="button" className="note-options-toggle" aria-expanded={expanded}
        aria-controls="note-settings" onClick={() => setExpandedNote(expanded ? undefined : note.paper.id)}>
        Opções da nota
      </button>
      <fieldset id="note-settings" className="note-settings" disabled={note.paper.locked || note.label.locked}>
        <legend>Nota adesiva</legend>
        <div className="paper-swatches">
          {Object.entries(NOTE_COLORS).map(([name, color]) => (
            <button type="button" key={color} aria-label={`Papel ${name}`} title={name}
              aria-pressed={note.paper.fillColor === color} onClick={() => onNoteChange({ fillColor: color })}>
              <span style={{ background: color }} />
            </button>
          ))}
        </div>
        <div className="paper-shapes" role="group" aria-label="Formato da nota">
          {NOTE_FORMATS.map(([shape, name, path]) => (
            <button type="button" key={shape} title={name} aria-label={`Formato ${name}`}
              aria-pressed={(note.paper.noteShape ?? "rect") === shape}
              onClick={() => onNoteChange({ noteShape: shape })}>
              <svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8"
                strokeLinejoin="round"><path d={path} /></svg>
            </button>
          ))}
        </div>
        <button type="button" onClick={() => onNoteChange({ checklist: true })}
          aria-pressed={/^[☐☑]( |$)/m.test(note.label.text)}>Lista de tarefas</button>
        <button type="button" onClick={onDuplicate}>Duplicar nota</button>
      </fieldset>
    </>
  );
}

export default function Toolbar({
  note, onNoteChange, onDuplicate, eraseWhole, onEraseWhole, recognizeShapes, onRecognizeShapes,
  activeTool, strokeWidth, onToolChange, disabled, style, mixedColors, styleType,
  onStyleChange, onStrokeWidthChange, onDelete, onUndo, onRedo, onImportImage, importing,
}: ToolbarProps) {
  const palette = useRef<HTMLDialogElement>(null);
  const imageInput = useRef<HTMLInputElement>(null);
  const [query, setQuery] = useState("");
  const search = normalizeSearch(query);
  const matches = TOOLS.filter(({ label }) => normalizeSearch(label).includes(search));
  const activeExtra = EXTRA_TOOLS.find(({ id }) => id === activeTool);
  const textDisabled = disabled || styleType !== "text";
  const hasFill = ["square", "rectangle", "diamond", "circle"].includes(styleType);
  const fillDisabled = disabled || !hasFill;
  const color = style?.color ?? DEFAULT_DRAWING_COLOR;
  const fillColor = style?.fillColor ?? DEFAULT_FILL;
  const font = style?.font ?? "system";
  const fontSize = style?.fontSize ?? DEFAULT_FONT_SIZE;
  const { colors, remember, favorites, toggleFavorite } = useRecentColors();
  const paletteProps = { colors, favorites, toggleFavorite };

  function openPalette() {
    setQuery("");
    palette.current?.showModal();
    palette.current?.querySelector("input")?.focus();
  }

  function selectSearchResult(tool: Tool) {
    onToolChange(tool);
    palette.current?.close();
  }

  function selectDockTool(tool: Tool) {
    onToolChange(tool === "erase" && activeTool === tool ? "select" : tool);
  }

  function chooseColor(value: string, fill = false) {
    remember(value);
    onStyleChange(fill ? { fillColor: value, noFill: false } : { color: value });
  }

  const handleShortcut = useEffectEvent((event: KeyboardEvent) => {
    if (disabled || event.defaultPrevented || event.isComposing) return;
    const target = event.target instanceof HTMLElement ? event.target : null;
    if (target?.isContentEditable || target?.closest("dialog, textarea, input:not([type=color]):not([type=file])")) return;

    if ((event.ctrlKey || event.metaKey) && !event.altKey) {
      const key = event.key.toLowerCase();
      if (event.shiftKey && key !== "z") return;

      if (key === "b" && styleType === "text") {
        event.preventDefault();
        if (!event.repeat) onStyleChange({ bold: !style?.bold });
        return;
      }

      const action = key === "z" ? (event.shiftKey ? onRedo : onUndo) : key === "y" ? onRedo : undefined;
      if (action) {
        event.preventDefault();
        action();
        return;
      }
    }

    if (event.ctrlKey || event.metaKey || target?.closest("input, select")) return;

    if (strokeWidth !== undefined && isStrokeTool(activeTool) && !event.altKey && ["+", "-"].includes(event.key)) {
      event.preventDefault();
      const step = activeTool === "pencil" ? 1 : 2;
      onStrokeWidthChange(activeTool, strokeWidth + (event.key === "+" ? step : -step));
      return;
    }

    if (event.key === "/" && !event.altKey && !event.repeat) {
      event.preventDefault();
      openPalette();
      return;
    }

    if (event.shiftKey || event.repeat) return;

    if (event.key === "Delete" && !event.altKey && onDelete) {
      event.preventDefault();
      onDelete();
      return;
    }

    if (!event.altKey) return;
    const tool = TOOLS.find(({ key }) => key === event.key.toUpperCase());
    if (tool) {
      event.preventDefault();
      onToolChange(tool.id);
    }
  });

  useEffect(() => {
    window.addEventListener("keydown", handleShortcut);
    return () => window.removeEventListener("keydown", handleShortcut);
  }, []);

  return (
    <nav className="toolbar" aria-label="Ferramentas do quadro">
      <dialog ref={palette} className="tool-search" aria-label="Buscar ferramenta">
        <input aria-label="Buscar ferramenta" placeholder="Buscar ferramenta…" value={query}
          onChange={event => setQuery(event.target.value)} onKeyDown={event => {
            if (event.key === "Enter" && matches[0]) selectSearchResult(matches[0].id);
          }} />
        {matches.map(({ id, label, key }) => (
          <button type="button" key={id} onClick={() => selectSearchResult(id)}>
            <ToolIcon tool={id} />{label}<kbd>Alt + {key}</kbd>
          </button>
        ))}
        {!matches.length && <p>Nenhuma ferramenta encontrada.</p>}
        <form method="dialog"><button>Fechar</button></form>
      </dialog>

      <div className="tool-dock-track">
        <div className="tool-dock">
          <div className="tool-dock-primary">
            <button type="button" className="search-trigger" disabled={disabled} onClick={openPalette}
              title="Buscar ferramenta (/)" aria-label="Buscar ferramenta">
              <svg aria-hidden="true" width="19" height="19" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                <circle cx="10" cy="10" r="7" /><path d="m15 15 6 6" />
              </svg>
            </button>
            <ShortcutMenu activeTool={activeTool} disabled={disabled} onToolChange={onToolChange} />

            <div className="drawing-tools" role="group" aria-label="Ferramentas de desenho">
              {DOCK_TOOLS.map(({ id, label, key, primary }) => (
                <button key={id} type="button" disabled={disabled} data-tool={id}
                  className={primary ? "icon-tool-button" : "icon-tool-button tool-secondary"}
                  aria-label={label} title={`${label} (Alt + ${key})`} aria-pressed={activeTool === id}
                  aria-keyshortcuts={`Alt+${key}`} onClick={() => selectDockTool(id)}>
                  <ToolIcon tool={id} />
                </button>
              ))}
              <label className="tool-color compact-style tool-secondary" title={importing ? "Abrindo imagem…" : "Inserir imagem"}>
                <ImageIcon />
                <input ref={imageInput} type="file" accept={IMAGE_TYPES.join(",")}
                  disabled={disabled || importing} aria-label="Inserir imagem" onChange={event => {
                    const file = event.currentTarget.files?.[0];
                    event.currentTarget.value = "";
                    if (file) onImportImage(file);
                  }} />
              </label>
            </div>

            <details className="more-tools">
              <summary aria-label={activeExtra ? `Mais ferramentas, ativa: ${activeExtra.label}` : "Mais ferramentas"}
                title={activeExtra?.label ?? "Mais ferramentas"}>
                {activeExtra ? <ToolIcon tool={activeExtra.id} /> : (
                  <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" aria-hidden="true">
                    <rect x="4" y="4" width="6" height="6" rx="1" /><rect x="14" y="4" width="6" height="6" rx="1" />
                    <rect x="4" y="14" width="6" height="6" rx="1" /><path d="M17 14v6m-3-3h6" />
                  </svg>
                )}
              </summary>
              <div className="more-tools-list">
                {EXTRA_TOOLS.map(({ id, label }) => (
                  <button type="button" key={id} disabled={disabled} aria-pressed={activeTool === id}
                    onClick={event => { selectDockTool(id); closeDetails(event.currentTarget); }}>
                    <ToolIcon tool={id} />{label}
                  </button>
                ))}
                <button type="button" disabled={disabled || importing}
                  onClick={event => { imageInput.current?.click(); closeDetails(event.currentTarget); }}>
                  <ImageIcon />Inserir imagem
                </button>
              </div>
            </details>
          </div>
        </div>
      </div>

      <div className="style-dock" role="group" aria-label="Estilo do elemento">
        <NoteOptions note={note} disabled={disabled} onNoteChange={onNoteChange} onDuplicate={onDuplicate} />

        {activeTool === "erase" && <label className="draw-setting">
          <input type="checkbox" disabled={disabled} checked={eraseWhole} onChange={event => onEraseWhole(event.target.checked)} />
          Apagar traço inteiro
        </label>}

        {activeTool === "pencil" && <label className="draw-setting">
          <input type="checkbox" disabled={disabled} checked={recognizeShapes} onChange={event => onRecognizeShapes(event.target.checked)} />
          Reconhecer formas
        </label>}

        {(styleType === "line" || styleType === "arrow") && <>
          <button type="button" aria-pressed={!!style?.dashed} disabled={disabled}
            onClick={() => onStyleChange({ dashed: !style?.dashed })}>Tracejado</button>
          {styleType === "arrow" && <label className="draw-setting">Ponta
            <select aria-label="Ponta da seta" disabled={disabled} value={style?.arrowStyle ?? "end"}
              onChange={event => onStyleChange({ arrowStyle: event.target.value as ElementStyle["arrowStyle"] })}>
              <option value="end">Simples</option><option value="both">Dupla</option><option value="open">Aberta</option>
            </select>
          </label>}
        </>}

        {style && !disabled && (
          <details className="shortcuts palette-menu" key={styleType}>
            <summary aria-label="Cor da ferramenta" title={hasFill ? "Cor do contorno" : "Cor da ferramenta"}>
              <span className="fill-preview" style={{ backgroundColor: color }} />
            </summary>
            <label className="tool-color">
              Cor personalizada
              <input className="color-swatch" type="color" value={color} onChange={event => chooseColor(event.target.value)} />
            </label>
            <ColorPalette {...paletteProps} value={color} onPick={chooseColor} />
          </details>
        )}

        {mixedColors && <button type="button" disabled={disabled} onClick={() => onStyleChange({ color })}>Aplicar cor à seleção</button>}

        <details className="shortcuts fill-menu" key={fillDisabled ? "fill-disabled" : "fill"}>
          <summary aria-label="Preenchimento" title={style?.noFill ? "Sem preenchimento" : "Preenchimento"}
            aria-disabled={fillDisabled} tabIndex={fillDisabled ? -1 : undefined}
            onClick={event => { if (fillDisabled) event.preventDefault(); }}>
            <span className="fill-preview" data-empty={Boolean(style?.noFill)}
              style={{ backgroundColor: style?.noFill ? "transparent" : fillColor }} />
          </summary>
          <div className="shortcut-list">
            <label className="tool-color">
              Cor do preenchimento
              <input type="color" value={fillColor} disabled={fillDisabled} onChange={event => chooseColor(event.target.value, true)} />
            </label>
            {!fillDisabled && <ColorPalette {...paletteProps} value={fillColor} onPick={value => chooseColor(value, true)} />}
            <button type="button" disabled={fillDisabled || !style?.noFill}
              onClick={() => onStyleChange({ fillColor, noFill: false })}>Aplicar cor</button>
            <button type="button" disabled={fillDisabled} aria-pressed={style?.noFill === true}
              onClick={() => onStyleChange({ noFill: true })}>Sem preenchimento</button>
          </div>
        </details>

        <label className="tool-color compact-style tool-font" style={{ fontFamily: FONTS[font].stack }}>
          {FONTS[font].label}
          <select aria-label="Fonte" value={font} disabled={textDisabled} onChange={event => {
            const font = event.target.value as keyof typeof FONTS;
            if (Object.hasOwn(FONTS, font)) onStyleChange({ font });
          }}>
            {Object.entries(FONTS).map(([id, { label }]) => <option key={id} value={id}>{label}</option>)}
          </select>
        </label>

        <button type="button" aria-label="Negrito" aria-pressed={style?.bold === true}
          aria-keyshortcuts="Control+B Meta+B" title="Negrito (Ctrl + B)" disabled={textDisabled}
          onClick={() => onStyleChange({ bold: !style?.bold })}><strong aria-hidden="true">B</strong></button>

        <label className="tool-color compact-style">
          {fontSize} px
          <select aria-label="Tamanho" value={fontSize} disabled={textDisabled}
            onChange={event => onStyleChange({ fontSize: Number(event.target.value) })}>
            {!FONT_SIZES.includes(fontSize) && <option value={fontSize}>{fontSize} px</option>}
            {FONT_SIZES.map(size => <option key={size} value={size}>{size} px</option>)}
          </select>
        </label>

        {strokeWidth !== undefined && isStrokeTool(activeTool) && (
          <label className="stroke-width">
            <span aria-hidden="true" style={{ height: Math.min(14, strokeWidth), background: color }} />
            {strokeWidth} px
            <input type="range" aria-label={activeTool === "erase" ? "Diâmetro da borracha" : "Espessura"}
              disabled={disabled} min={activeTool === "erase" ? 2 : 1} max={MAX_STROKE_WIDTH}
              value={strokeWidth} aria-valuetext={strokeWidth + " px"}
              onChange={event => onStrokeWidthChange(activeTool, event.currentTarget.valueAsNumber)} />
          </label>
        )}
      </div>
    </nav>
  );
}