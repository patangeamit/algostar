from django.db import models


class SubmissionStatus(models.TextChoices):
    PENDING = "PENDING", "Pending"
    QUEUED = "QUEUED", "Queued"
    RUNNING = "RUNNING", "Running"
    ACCEPTED = "ACCEPTED", "Accepted"
    WRONG_ANSWER = "WRONG_ANSWER", "Wrong Answer"
    COMPILATION_ERROR = "COMPILATION_ERROR", "Compilation Error"
    RUNTIME_ERROR = "RUNTIME_ERROR", "Runtime Error"
    TIME_LIMIT_EXCEEDED = "TIME_LIMIT_EXCEEDED", "Time Limit Exceeded"
    MEMORY_LIMIT_EXCEEDED = "MEMORY_LIMIT_EXCEEDED", "Memory Limit Exceeded"
    INTERNAL_ERROR = "INTERNAL_ERROR", "Internal Error"
    FAILED = "FAILED", "Failed"
    CANCELLED = "CANCELLED", "Cancelled"


class ProblemDifficulty(models.TextChoices):
    EASY = "EASY", "Easy"
    MEDIUM = "MEDIUM", "Medium"
    HARD = "HARD", "Hard"


class ProgrammingLanguage(models.TextChoices):
    PYTHON = "python", "Python"
    JAVA = "java", "Java"
    CPP = "cpp", "C++"


class ThemePreference(models.TextChoices):
    DARK = "dark", "Dark"
    LIGHT = "light", "Light"


class SystemDesignCategory(models.TextChoices):
    CORE_CONCEPTS = "CORE_CONCEPTS", "Core Concepts"
    QUESTION_WALKTHROUGH = "QUESTION_WALKTHROUGH", "Question Walkthrough"
    KEY_TECHNOLOGIES = "KEY_TECHNOLOGIES", "Key Technologies"
    PATTERNS = "PATTERNS", "Patterns"
    ADVANCED_TOPICS = "ADVANCED_TOPICS", "Advanced Topics"
