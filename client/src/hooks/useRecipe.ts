import { useEffect, useState } from "react";
import apiClient from "../components/pages/Client";
import type { RecipeModel } from "../types";

export default function useRecipe(id?: string, initial?: RecipeModel) {
	const [recipe, setRecipe] = useState<RecipeModel | null>(initial ?? null);
	const [loading, setLoading] = useState<boolean>(!initial && !!id);
	const [error, setError] = useState<Error | null>(null);

	useEffect(() => {
		if (!id) return;
		let cancelled = false;
		setRecipe(initial ?? null);
		setLoading(true);
		setError(null);

		apiClient
			.get<RecipeModel>(`/api/recipes/${id}`)
			.then((resp) => {
				if (!cancelled) {
					setRecipe(resp.data);
					setLoading(false);
				}
			})
			.catch((err) => {
				if (!cancelled) {
					setRecipe(null);
					setError(err as Error);
					setLoading(false);
				}
			});

		return () => {
			cancelled = true;
		};
	}, [id, initial]);

	return { recipe, setRecipe, loading, error };
}
