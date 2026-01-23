import type { Response } from 'express';
import type { ChatCompletionCreateParamsNonStreaming } from 'openai/resources';
import OpenAI from 'openai';
import Pokedex, { type Pokemon } from 'pokedex-promise-v2';
import type { ErrorResponseDTO } from '#types';

// declare an async function to fetch pokemon, which will resolve
// in a promise of type Pokemon
export const getPokemon = async ({ pokemonName }: { pokemonName: string }): Promise<Pokemon> => {
  console.log(`\x1b[35mFunction get_pokemon called with: ${pokemonName}\x1b[0m`);

  const P = new Pokedex({
    timeout: 60000 // can set a custom timeout; by default this is set to 10s
  });
  return await P.getPokemonByName(pokemonName.toLowerCase());
};

// declare an async function which will resolve in a promise
// of type ErrorResponseDTO, containing 2 properties, success and the error
export const returnError = async ({ message }: { message: string }): Promise<ErrorResponseDTO> => {
  console.log(`\x1b[35mError: ${message}\x1b[0m`);

  return {
    success: false,
    error: message
  };
};

// create generic function which takes multiple parameters:
// the client connection / url
// the response
// the request
// and the stream
export const createOpenAICompletion = async (
  client: OpenAI,
  res: Response,
  ollamaRequest: ChatCompletionCreateParamsNonStreaming,
  stream: boolean
) => {
  // check if the stream is provided, `stream: true`
  if (stream) {
    // if stream is provided, we add the property to the request with a spread operator
    const completion = await client.chat.completions.create({
      ...ollamaRequest,
      stream
    });
    // and we set the headers needed for streaming, to keep the connection alive
    // after each chunk of data is received and to get the data returned with a
    // text/event-stream type instead of application/json
    res.setHeader('Content-Type', 'text/event-stream');
    res.setHeader('Cache-Control', 'no-cache');
    res.setHeader('Connection', 'keep-alive');

    // loops through each chunk of data and return the content from them,
    // and return them (write) in the response with the format `data: ...`
    for await (const part of completion) {
      if (part.choices[0]?.delta?.content) {
        res.write(`data: ${part.choices[0].delta.content}\n\n`);
      }
    }
    // closes the connection once every chunk is returned
    res.end();
    return;
    // if the stream property is not provided, we get the data in a single response
    // and return it with a status of 200 and write inside an object the content as
    // a value assigned to the completion property
    // if the response does not return content, we fallback to a default message
  } else {
    const completion = await client.chat.completions.create(ollamaRequest);
    res
      .status(200)
      .json({ completion: completion.choices[0]?.message.content || 'No completion generated' });
  }
};
