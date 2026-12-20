// C playground examples (kept out of the lazy interpreter chunk so
// the tool screen renders instantly; runC loads only on Run).
export const C_EXAMPLES: { name: string; code: string; input: string }[] = [
  {
    name: "Hello World",
    input: "",
    code: `#include <stdio.h>\nint main() {\n    char name[] = "Miskatul Miskat";\n    printf("Hello, %s!\\n", name);\n    printf("Chapter 5: Programming Language\\n");\n    return 0;\n}`,
  },
  {
    name: "যোগ-বিয়োগ",
    input: "",
    code: `#include <stdio.h>\nint main() {\n    int a = 25, b = 10;\n    int sum = a + b;\n    int sub = a - b;\n    printf("Sum = %d\\n", sum);\n    printf("Sub = %d\\n", sub);\n    printf("Average = %.2f\\n", (float)sum / 2);\n    return 0;\n}`,
  },
  {
    name: "scanf ইনপুট",
    input: "15 7",
    code: `#include <stdio.h>\nint main() {\n    int a, b;\n    printf("Two numbers: ");\n    scanf("%d %d", &a, &b);\n    printf("%d + %d = %d\\n", a, b, a + b);\n    return 0;\n}`,
  },
  {
    name: "জোড়-বিজোড় (if-else)",
    input: "17",
    code: `#include <stdio.h>\nint main() {\n    int n;\n    scanf("%d", &n);\n    if (n % 2 == 0) {\n        printf("%d is Even\\n", n);\n    } else {\n        printf("%d is Odd\\n", n);\n    }\n    return 0;\n}`,
  },
  {
    name: "গ্রেড (else if)",
    input: "82",
    code: `#include <stdio.h>\nint main() {\n    int mark;\n    scanf("%d", &mark);\n    printf("Name: Miskatul Miskat\\n");\n    if (mark >= 80) printf("Grade: A+\\n");\n    else if (mark >= 70) printf("Grade: A\\n");\n    else if (mark >= 60) printf("Grade: A-\\n");\n    else if (mark >= 50) printf("Grade: B\\n");\n    else printf("Grade: F\\n");\n    return 0;\n}`,
  },
  {
    name: "for লুপ: যোগফল",
    input: "",
    code: `#include <stdio.h>\nint main() {\n    int i, sum = 0;\n    for (i = 1; i <= 10; i++) {\n        sum = sum + i;\n    }\n    printf("1+2+...+10 = %d\\n", sum);\n    return 0;\n}`,
  },
  {
    name: "while লুপ: নামতা",
    input: "7",
    code: `#include <stdio.h>\nint main() {\n    int n, i = 1;\n    scanf("%d", &n);\n    while (i <= 10) {\n        printf("%d x %d = %d\\n", n, i, n * i);\n        i++;\n    }\n    return 0;\n}`,
  },
  {
    name: "অ্যারে",
    input: "",
    code: `#include <stdio.h>\nint main() {\n    int marks[5] = {85, 92, 78, 90, 88};\n    int i, sum = 0, max = marks[0];\n    for (i = 0; i < 5; i++) {\n        sum += marks[i];\n        if (marks[i] > max) max = marks[i];\n    }\n    printf("Total = %d\\n", sum);\n    printf("Average = %.2f\\n", (float)sum / 5);\n    printf("Highest = %d\\n", max);\n    return 0;\n}`,
  },
  {
    name: "ফাংশন",
    input: "",
    code: `#include <stdio.h>\nint square(int x) {\n    return x * x;\n}\nint main() {\n    int i;\n    for (i = 1; i <= 5; i++) {\n        printf("%d er borggo = %d\\n", i, square(i));\n    }\n    return 0;\n}`,
  },
  {
    name: "তারার প্যাটার্ন",
    input: "",
    code: `#include <stdio.h>\nint main() {\n    int i, j;\n    for (i = 1; i <= 5; i++) {\n        for (j = 1; j <= i; j++) {\n            printf("* ");\n        }\n        printf("\\n");\n    }\n    return 0;\n}`,
  },
];
