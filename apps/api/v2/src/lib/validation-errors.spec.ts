import "reflect-metadata";

import { compactValidationErrors, MAX_VALIDATION_ERRORS_PER_LEVEL } from "@/lib/validation-errors";
import { Type } from "class-transformer";
import { IsArray, IsInt, IsString, ValidateNested, validate } from "class-validator";
import { plainToInstance } from "class-transformer";

class Slot {
  @IsString()
  startTime!: string;

  @IsInt()
  day!: number;
}

class Schedule {
  @IsString()
  name!: string;

  @IsArray()
  @ValidateNested({ each: true })
  @Type(() => Slot)
  availability!: Slot[];
}

describe("compactValidationErrors", () => {
  const validateSchedule = (items: number) =>
    validate(
      plainToInstance(Schedule, { name: "x", availability: Array.from({ length: items }, () => ({})) }),
      {
        whitelist: true,
      }
    );

  it("names property and rule", async () => {
    const compact = compactValidationErrors(await validateSchedule(1));
    expect(compact).toEqual([
      {
        property: "availability",
        children: [
          {
            property: "0",
            children: [
              { property: "startTime", constraints: { isString: "startTime must be a string" } },
              { property: "day", constraints: { isInt: "day must be an integer number" } },
            ],
          },
        ],
      },
    ]);
  });

  it("does not echo the input and stays small for a list of a thousand invalid elements", async () => {
    const errors = await validateSchedule(1000);
    const request = JSON.stringify({ name: "x", availability: Array.from({ length: 1000 }, () => ({})) });

    // what used to be sent: every child error carries the whole list
    expect(JSON.stringify({ errors }).length).toBeGreaterThan(1_000_000);

    const compact = compactValidationErrors(errors);
    const response = JSON.stringify({ errors: compact });
    expect(response.length).toBeLessThan(request.length + 4096);
    expect(response).not.toContain('"target"');
    expect(response).not.toContain('"value"');

    const children = compact[0].children ?? [];
    expect(children).toHaveLength(MAX_VALIDATION_ERRORS_PER_LEVEL + 1);
    expect(children[children.length - 1].constraints?.truncated).toBe(
      `${1000 - MAX_VALIDATION_ERRORS_PER_LEVEL} more validation errors not shown`
    );
  });
});
