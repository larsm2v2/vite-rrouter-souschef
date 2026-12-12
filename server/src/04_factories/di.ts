import "reflect-metadata"; // ensure reflect metadata is available
import { container } from "tsyringe";

// Repositories
import { UserRepository } from "../03_adapters/repositories/UserRepository";
import { RecipeRepository } from "../03_adapters/repositories/RecipeRepository";
import { GroceryRepository } from "../03_adapters/repositories/GroceryRepository";
import { MealPlanRepository } from "../03_adapters/repositories/MealPlanRepository";
import { ShoppingListVersionRepository } from "../03_adapters/repositories/ShoppingListVersionRepository";
import { RecipeActivityLogRepository } from "../03_adapters/repositories/RecipeActivityLogRepository";
import { AlreadyStockedRepository } from "../03_adapters/repositories/AlreadyStockedRepository";
import { RecipeCompletionRepository } from "../03_adapters/repositories/RecipeCompletionRepository";
import { PlannerSettingsRepository } from "../03_adapters/repositories/PlannerSettingsRepository";
import { GetUserProfile } from "../02_use_cases/GetUserProfile";
import { UpdateUserProfile } from "../02_use_cases/UpdateUserProfile";
import { GetGroceryList } from "../02_use_cases/GetGroceryList";
import { GetMealPlan } from "../02_use_cases/GetMealPlan";
import { CreateMealPlan } from "../02_use_cases/CreateMealPlan";
import { ManageMealPlan } from "../02_use_cases/ManageMealPlan";
import {
  CompleteRecipe,
  PlannerSettingsUseCase,
} from "../02_use_cases/CookingHistory";
import { GetShoppingListVersion } from "../02_use_cases/GetShoppingListVersion";
import { CreateShoppingListVersion } from "../02_use_cases/CreateShoppingListVersion";
import { LogRecipeActivity } from "../02_use_cases/LogRecipeActivity";
import { GetRecipeActivityLog } from "../02_use_cases/GetRecipeActivityLog";
import { CreateRecipe } from "../02_use_cases/CreateRecipe";
import { UpdateRecipe } from "../02_use_cases/UpdateRecipe";
import { DeleteRecipe } from "../02_use_cases/DeleteRecipe";
import { SetRecipeActive } from "../02_use_cases/SetRecipeActive";
import { LogAudit } from "../02_use_cases/AuditLogging";
import { CheckAuthentication } from "../02_use_cases/CheckAuthentication";
import { LogoutUser } from "../02_use_cases/LogoutUser";
import { GetAlreadyStocked } from "../02_use_cases/GetAlreadyStocked";
import { UpdateAlreadyStocked } from "../02_use_cases/UpdateAlreadyStocked";
import { GenerateShareToken } from "../02_use_cases/GenerateShareToken";
import { GetRecipeByShareToken } from "../02_use_cases/GetRecipeByShareToken";
import { AcceptSharedRecipe } from "../02_use_cases/AcceptSharedRecipe";
import { ImportRecipeFromUrl } from "../02_use_cases/ImportRecipeFromUrl";

// Controllers
import { UserController } from "../03_adapters/controllers/UserController";
import { GroceryController } from "../03_adapters/controllers/GroceryController";
import { MealPlanController } from "../03_adapters/controllers/MealPlanController";
import { CookingHistoryController } from "../03_adapters/controllers/CookingHistoryController";
import { ShoppingListController } from "../03_adapters/controllers/ShoppingListController";
import { RecipeActivityController } from "../03_adapters/controllers/RecipeActivityController";
import { AlreadyStockedController } from "../03_adapters/controllers/AlreadyStockedController";
import { RecipeImportController } from "../03_adapters/controllers/RecipeImportController";

// Register repositories as singletons
container.registerSingleton(UserRepository, UserRepository);
container.registerSingleton(RecipeRepository, RecipeRepository);
container.registerSingleton(GroceryRepository, GroceryRepository);
container.registerSingleton(MealPlanRepository, MealPlanRepository);
container.registerSingleton(
  ShoppingListVersionRepository,
  ShoppingListVersionRepository,
);
container.registerSingleton(
  RecipeActivityLogRepository,
  RecipeActivityLogRepository,
);
container.registerSingleton(AlreadyStockedRepository, AlreadyStockedRepository);
container.registerSingleton(RecipeCompletionRepository, RecipeCompletionRepository);
container.registerSingleton(PlannerSettingsRepository, PlannerSettingsRepository);
container.registerSingleton(GetUserProfile, GetUserProfile);
container.registerSingleton(UpdateUserProfile, UpdateUserProfile);
container.registerSingleton(GetGroceryList, GetGroceryList);
container.registerSingleton(GetMealPlan, GetMealPlan);
container.registerSingleton(CreateMealPlan, CreateMealPlan);
container.registerSingleton(ManageMealPlan, ManageMealPlan);
container.registerSingleton(CompleteRecipe, CompleteRecipe);
container.registerSingleton(PlannerSettingsUseCase, PlannerSettingsUseCase);
container.registerSingleton(GetShoppingListVersion, GetShoppingListVersion);
container.registerSingleton(
  CreateShoppingListVersion,
  CreateShoppingListVersion,
);
container.registerSingleton(LogRecipeActivity, LogRecipeActivity);
container.registerSingleton(GetRecipeActivityLog, GetRecipeActivityLog);
container.registerSingleton(GetAlreadyStocked, GetAlreadyStocked);
container.registerSingleton(UpdateAlreadyStocked, UpdateAlreadyStocked);

// Additional use-cases
container.registerSingleton(LogAudit, LogAudit);
container.registerSingleton(CheckAuthentication, CheckAuthentication);
container.registerSingleton(LogoutUser, LogoutUser);
// Recipe use-cases and controller
container.registerSingleton(CreateRecipe, CreateRecipe);
container.registerSingleton(UpdateRecipe, UpdateRecipe);
container.registerSingleton(DeleteRecipe, DeleteRecipe);
container.registerSingleton(SetRecipeActive, SetRecipeActive);
container.registerSingleton(GenerateShareToken, GenerateShareToken);
container.registerSingleton(GetRecipeByShareToken, GetRecipeByShareToken);
container.registerSingleton(AcceptSharedRecipe, AcceptSharedRecipe);
container.registerSingleton(ImportRecipeFromUrl, ImportRecipeFromUrl);
container.registerSingleton(
  require("../03_adapters/controllers/RecipeController").RecipeController,
  require("../03_adapters/controllers/RecipeController").RecipeController,
);

// Register controllers
container.registerSingleton(UserController, UserController);
container.registerSingleton(GroceryController, GroceryController);
container.registerSingleton(MealPlanController, MealPlanController);
container.registerSingleton(CookingHistoryController, CookingHistoryController);
container.registerSingleton(ShoppingListController, ShoppingListController);
container.registerSingleton(RecipeActivityController, RecipeActivityController);
container.registerSingleton(AlreadyStockedController, AlreadyStockedController);
container.registerSingleton(RecipeImportController, RecipeImportController);

export default container;
