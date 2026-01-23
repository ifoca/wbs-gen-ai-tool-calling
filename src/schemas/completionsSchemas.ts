import { z } from 'zod';

export const PromptBodySchema = z.object({
  prompt: z
    .string()
    .min(1, 'Prompt cannot be empty')
    .max(1000, 'Prompt cannot exceed 1000 characters'),
  stream: z.boolean().optional().default(false) // set the stream to false by default
});

// declaring a schema for the Intent
export const Intent = z.object({
  isPokemon: z.boolean(), // expects true or false if the user input was identified as passing the system validation
  type: z.string(),
  pokemonName: z.string(),
  aiReason: z.string() // why AI decided what it decided
});

// declaring a final response format
export const FinalResponse = z.object({
  isPokemon: z.boolean(),
  pokemonInfo: z
    .object({
      id: z.number(),
      name: z.string(),
      aboutSpecies: z.string(),
      types: z.array(z.string()),
      abilities: z.array(z.string()),
      abilitiesExplained: z.string(),
      frontSpriteURL: z.string()
    })
    .optional()
    .nullable(),
  error: z.string().optional().nullable()
});
