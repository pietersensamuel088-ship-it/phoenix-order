from openai import OpenAI

client = OpenAI()

response = client.responses.create(
    model="gpt-5.6",
    input="Say hello and confirm the API is working."
)

print(response.output_text)