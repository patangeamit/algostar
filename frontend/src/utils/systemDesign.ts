import type { SystemDesignCategory } from "../types/api";

export interface SystemDesignCategoryMeta {
  value: SystemDesignCategory;
  label: string;
  shortLabel: string;
}

export const SYSTEM_DESIGN_CATEGORIES: readonly SystemDesignCategoryMeta[] = [
  {
    value: "CORE_CONCEPTS",
    label: "Core Concepts",
    shortLabel: "Core Concept",
  },
  {
    value: "QUESTION_WALKTHROUGH",
    label: "Question Walkthrough",
    shortLabel: "Walkthrough",
  },
  {
    value: "KEY_TECHNOLOGIES",
    label: "Key Technologies",
    shortLabel: "Key Technology",
  },
  {
    value: "PATTERNS",
    label: "Patterns",
    shortLabel: "Pattern",
  },
  {
    value: "ADVANCED_TOPICS",
    label: "Advanced Topics",
    shortLabel: "Advanced Topic",
  },
] as const;

const CATEGORY_META_MAP: Record<SystemDesignCategory, SystemDesignCategoryMeta> =
  Object.fromEntries(
    SYSTEM_DESIGN_CATEGORIES.map((item) => [item.value, item]),
  ) as Record<SystemDesignCategory, SystemDesignCategoryMeta>;

export function getSystemDesignCategoryLabel(
  category: SystemDesignCategory,
): string {
  return CATEGORY_META_MAP[category]?.label ?? category;
}

export function getSystemDesignCategoryShortLabel(
  category: SystemDesignCategory,
): string {
  return CATEGORY_META_MAP[category]?.shortLabel ?? category;
}
