import React from "react";
import { Link, useOutletContext } from "react-router-dom";
import type { RecipeModel } from "../../types";
import RecipeDetails from "../Recipes/Recipe Details/RecipeDetails";

const RecipeDetailPage: React.FC = () => {
  const { setRecipes, setRecipeToDisplay } = useOutletContext<{
    setRecipes: React.Dispatch<React.SetStateAction<RecipeModel[]>>;
    setRecipeToDisplay: React.Dispatch<React.SetStateAction<RecipeModel | null>>;
  }>();
  return (
    <div style={{ padding: 16 }}>
      <div style={{ marginBottom: 12 }}>
        <Link to="/recipes">← Back to recipes</Link>
      </div>
      {/* Render RecipeDetails without passing showRecipe so it will use route state or fetch */}
      <RecipeDetails
        // Keep selection UI disabled when rendered as a dedicated page
        isSelected={false}
        onSelectedRecipesChange={() => {}}
        showAddToSelectedRecipes={false}
        canEdit={true}
        onRecipeUnavailable={(recipeId) => {
          setRecipes((recipes) => recipes.filter((recipe) => recipe.id !== recipeId));
          setRecipeToDisplay((recipe) => recipe?.id === recipeId ? null : recipe);
        }}
      />
    </div>
  );
};

export default RecipeDetailPage;
