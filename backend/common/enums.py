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
    FAILED = "FAILED", "Failed"


class ProgrammingLanguage(models.TextChoices):
    PYTHON = "python", "Python"
    JAVA = "java", "Java"
    CPP = "cpp", "C++"