import { BookOpen, Cpu, Layers, Sparkles, Workflow } from "lucide-react";
import type { SystemDesignCategory } from "../types/api";
import { getSystemDesignCategoryShortLabel } from "../utils/systemDesign";

const CATEGORY_ICONS: Record<SystemDesignCategory, typeof BookOpen> = {
  CORE_CONCEPTS: BookOpen,
  QUESTION_WALKTHROUGH: Layers,
  KEY_TECHNOLOGIES: Cpu,
  PATTERNS: Workflow,
  ADVANCED_TOPICS: Sparkles,
};

interface SystemDesignCategoryBadgeProps {
  category: SystemDesignCategory;
}

export function SystemDesignCategoryBadge({
  category,
}: SystemDesignCategoryBadgeProps) {
  const Icon = CATEGORY_ICONS[category] ?? BookOpen;
  return (
    <span className="badge badge--pending">
      <Icon size={12} />
      {getSystemDesignCategoryShortLabel(category)}
    </span>
  );
}
