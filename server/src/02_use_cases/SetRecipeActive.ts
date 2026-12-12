import { injectable, inject } from "tsyringe";
import { RecipeRepository } from "../03_adapters/repositories/RecipeRepository";

@injectable()
export class SetRecipeActive {
  constructor(
    @inject(RecipeRepository) private recipeRepository: RecipeRepository,
  ) {}

  execute(recipeId: number, userId: number, isActive: boolean): Promise<boolean> {
    return this.recipeRepository.setActive(recipeId, userId, isActive);
  }
}
