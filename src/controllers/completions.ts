import type { RequestHandler } from 'express';
import type { ChatCompletionMessageParam, ChatCompletionTool } from 'openai/resources';
import OpenAI from 'openai';
import type { Pokemon } from 'pokedex-promise-v2';
import type { ErrorResponseDTO, FinalResponseDTO, IncomingPrompt } from '#types';
import { getPokemon, returnError } from '#utils';
import { zodResponseFormat } from 'openai/helpers/zod.mjs';
import { FinalResponse } from '#schemas';

// declaring a list of available tools that we have available
// they will have a ChatCompletionTool type
// here we are telling the AI how our functions / tools look like
const tools: ChatCompletionTool[] = [
  {
    type: 'function',
    // describing the get_pokemon function
    function: {
      strict: true, // tells the model to stick to our schema and not add any extra fields
      name: 'get_pokemon', // the name the model will request in the tools calls; ai will switch the name to be snake_case
      description: 'Get details for a single Pokémon by name', // explains to the model what the function is doing
      parameters: {
        type: 'object', //
        description: 'The name of the Pokémon to get details for',
        properties: {
          pokemonName: {
            type: 'string',
            description: 'The name of the Pokémon to get details for',
            example: 'Pikachu' // optionally add an example so the model know what to expect
          }
        },
        required: ['pokemonName'], // the only argument the tool accepts
        additionalProperties: false // we disallow extra random keys, so the schema stays predictable
      }
    }
  },
  {
    type: 'function',
    // describing the return_error function
    function: {
      strict: true,
      name: 'return_error',
      // the model relies on this description for when to use this function
      description: 'Return an error when the user asks something that is NOT about Pokemon.',
      parameters: {
        type: 'object',
        description: 'The reason why the question is not about Pokémon',
        properties: {
          message: {
            type: 'string',
            description: 'The reason why the question is not about Pokémon',
            example: 'This question is not about Pokémon.'
          }
        },
        required: ['message'],
        additionalProperties: false
      }
    }
  }
];

export const createCompletion: RequestHandler<unknown, FinalResponseDTO, IncomingPrompt> = async (
  req,
  res
) => {
  const { prompt, stream } = req.body;
  // define the client connection and use the api key and the url
  const client = new OpenAI({
    apiKey:
      process.env.NODE_ENV === 'development'
        ? process.env.LOCAL_OLLAMA_KEY
        : process.env.GEMINI_API_KEY,
    baseURL:
      process.env.NODE_ENV === 'development'
        ? process.env.LOCAL_OLLAMA_URL
        : process.env.GEMINI_AI_BASE_URL
  });
  // define the model to be used for the llm
  const model =
    process.env.NODE_ENV === 'development'
      ? process.env.LOCAL_OLLAMA_MODEL!
      : process.env.GEMINI_AI_MODEL!;

  // define the message chain / context
  // each message in the chain is an object with 2 properties, role and content
  // we add the ChatCompletionMessageParam type here and we hint that this is
  // going to be an array of messages
  const messages: ChatCompletionMessageParam[] = [
    {
      role: 'system',
      // giving the context to the system so it narrows down how to handle this request
      // we instruct the model which of the available function to use,
      // depending on content inserted by the user in prompt
      content: `You determine if a question is about Pokémon. 
       If the user ask about a Pokémon, you will call the get_pokemon function to fetch data about it.
       If the question is not about Pokémon, you will call the return_error function with a reason why 
       the question is not about Pokémon.
      `
    },
    // the second message in the chain is the user prompt
    {
      role: 'user',
      content: prompt
    }
  ];

  // # 1. Tool calling - ask the model (it may request tool calls)
  // we are making a first call to the model here to check if the prompt
  // is about a Pokemon and we create the response
  const checkIntentCompletion = await client.chat.completions.create({
    model,
    tools, // we are adding here a hint that there are tools available
    tool_choice: 'auto', // this property with auto value lets the model choose which function can be called (either get_pokemon or return_error)
    messages,
    temperature: 0 // makes the model less creative and straightforward
  });

  // here we are accessing the response returned by the model
  const checkIntentCompletionMessage = checkIntentCompletion.choices[0]?.message;
  // console.log('Completion message', checkIntentCompletionMessage);

  // console logging the full intent completion response to capture
  // the model (e.g. that I am seeing the correct model as set in the env file)
  // console.log(checkIntentCompletion);
  // console.log(checkIntentCompletionMessage);

  // console logging the function the model chose to call (either return_error OR to get_pokemon)
  console.log(checkIntentCompletion.choices[0]?.message.tool_calls);

  // check if AI managed to find a pokemon name in the prompt or not
  // and if a tool calling has been made, otherwise return a 500 directly
  if (!checkIntentCompletionMessage) {
    res.status(500).json({
      success: false,
      error: 'Failed to generate a response from the model.'
    });
    return;
  }

  // # 2. Keep the history - add the assistant message (with the tool_calls)
  // in case we have a message returned by the model, we need to add it to
  // the conversation history, so we have a decision on what to do as a next step
  messages.push(checkIntentCompletionMessage);
  console.log('Messages array at this point 2', messages);
  // At this point the messages have 3 objects:
  // - one for the system containing the instructions
  // - second one from the user, containing the user prompt
  // - third one from the assistant, containing a message with the tool_calls

  // # 3. Tool calling - run tools (from 0 to n)
  // The tools might reply with 0, 1 or multiple tool_calls, reason why
  // we need to iterate over the tool_calls array
  for (const toolCall of checkIntentCompletionMessage.tool_calls || []) {
    // return a list of all the available toolCalls or an empty array
    // in case nothing is returned from the previous call
    console.log('toolCall:', toolCall);
    if (toolCall.type === 'function') {
      // extracting the name and the arguments from the tool_calls
      const name = toolCall.function.name;
      const args = JSON.parse(toolCall.function.arguments);
      console.log(`\x1b[35mTool call detected: ${name} with args: ${JSON.stringify(args)}\x1b[0m`);

      // depending on the function chosen, save the response in the result variable
      let result: Pokemon | ErrorResponseDTO | string = '';

      // if the name is return_error, the args will have a message with the reason why
      // the prompt did not identify a pokemon name and called the error function
      // otherwise, the arguments will return the pokemonName property
      // with the Pokemon name identified in the prompt as a pokemon name
      // the 2 properties are mandatory to be returned in the response, because we
      // instructed the AI model in the tools ChatCompletionTool / definition to return them
      if (name === 'get_pokemon') {
        console.log('We will get a pokemon through tool calling');
        result = await getPokemon({ pokemonName: args.pokemonName });
        // we should be sure args.pokemonName property is there because we
        // instructed the model to return it after the first call
      }
      if (name === 'return_error') {
        console.log('We will get the error message through tool calling');
        result = await returnError({ message: args.message });
        // we should be sure args.message property is there because we
        // instructed the model to return it after the first call
      }
      // now that we have the decision taken by the model, and a function
      // was called, so we need to push this choice back to the messages
      messages.push({
        role: 'tool',
        tool_call_id: toolCall.id,
        content: result.toString()
        // content: JSON.stringify(result)
      });
    }
  }

  // At this point the messages have 4 objects:
  // - one for the system containing the instructions
  // - second one from the user, containing the user prompt
  // - third one from the assistant, containing a message with the tool_calls
  // - fourth one from the tool, containing the function which the model
  // decided to call and the response of that async function inside the content property
  console.log('Messages array at this point 3', messages);
  // this will return the content for the call made by the model by using the function
  console.log(messages[3]?.content);

  // # 4. Create final response
  // this will include the whole history of messages, including the last
  // response which is holding the content of the function call
  const finalCompletion = await client.chat.completions.parse({
    model,
    messages,
    temperature: 0,
    response_format: zodResponseFormat(FinalResponse, 'FinalResponse')
  });
  // // console logging to get the response including the model
  console.log(finalCompletion.choices);

  const finalResponse = finalCompletion.choices[0]?.message.parsed;

  if (!finalResponse) {
    res.status(500).json({
      completion: 'Failed to generate a final response.'
    });
    return;
  }
  // logging to the console the parsed response
  // console.log(finalResponse);

  res.json(finalResponse);
};
