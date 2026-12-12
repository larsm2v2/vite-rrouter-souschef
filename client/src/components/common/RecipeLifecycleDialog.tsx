import { useEffect, useRef } from "react";

interface Props {
  name: string;
  permanent: boolean;
  busy: boolean;
  error: string | null;
  onConfirm: () => void;
  onClose: () => void;
}

export default function RecipeLifecycleDialog({
  name,
  permanent,
  busy,
  error,
  onConfirm,
  onClose,
}: Props) {
  const dialog = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const element = dialog.current;
    element?.showModal();
    return () => element?.close();
  }, []);

  return (
    <dialog
      ref={dialog}
      className="recipe-lifecycle-dialog"
      aria-labelledby="recipe-lifecycle-title"
      aria-describedby="recipe-lifecycle-description"
      onCancel={(event) => {
        event.preventDefault();
        if (!busy) onClose();
      }}
    >
      <h2 id="recipe-lifecycle-title">
        {permanent ? "Permanently delete recipe?" : "Deactivate recipe?"}
      </h2>
      <p id="recipe-lifecycle-description">
        {permanent
          ? `Permanently delete "${name}" and its recipe details and cooking history? This cannot be undone. Planned meals keep their name, but no longer link to the recipe. Existing grocery items are kept.`
          : `Deactivate "${name}"? It will be hidden from active recipes and unavailable for new plans or sharing. Existing plans and grocery items are kept. You can reactivate it from Deactivated recipes.`}
      </p>
      {error && <p role="alert">{error}</p>}
      <div className="recipe-actions-row">
        <button type="button" autoFocus disabled={busy} onClick={onClose}>
          Cancel
        </button>
        <button
          type="button"
          className={permanent ? "recipe-danger-btn" : ""}
          disabled={busy}
          onClick={onConfirm}
        >
          {busy ? "Saving..." : permanent ? "Permanently delete" : "Deactivate"}
        </button>
      </div>
    </dialog>
  );
}
