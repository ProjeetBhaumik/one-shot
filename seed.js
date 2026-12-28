export const firstShot = {
  id: 'build-one-shot-from-scratch',
  title: 'Build One Shot from scratch',
  description: 'The actual prompt used to create One Shot itself, from the first product brief through the working prototype.',
  category: 'Product building',
  content: `Build a functional web application called **One Shot**.



One Shot is a platform for discovering, sharing and reusing AI prompts that help people accomplish specific tasks.

## Objective

Create the smallest complete proof of concept of this product. It should feel like a polished, thoughtfully designed early-stage startup product, rather than a generic AI-generated dashboard.

## Core experience

The homepage should revolve around one question: “What do you want to do?”



Users should be able to:

- Search existing prompts by task, keyword or category.
- Browse a clean library of prompts.
- Open individual prompts to understand their purpose and read their full content.
- Copy the complete prompt to their clipboard.
- Publish a new prompt by providing a title, description, category and prompt content.

Each prompt is called a **Shot**.

## The first Shot

Seed the application with exactly one genuine Shot called “Build One Shot from scratch”.



Its prompt content must be the complete, original user message you are currently reading, reproduced verbatim.



Its description should explain that this is the actual prompt used to create the platform itself.



Do not populate the application with invented users, fake engagement statistics or fictional community contributions.

## Design

Develop a distinctive, minimalist visual identity. Prioritise excellent typography, generous spacing, intuitive navigation and a prominent search experience.



Make the interface responsive and polished enough to demonstrate to someone who has never heard of the concept.

## Engineering

Use a lightweight, maintainable architecture with reusable components and a clearly defined prompt data model.



Local storage is sufficient for this initial prototype. Ensure newly created prompts persist across refreshes and clearly distinguish local persistence from genuinely shared online storage.



Do not introduce authentication, payments, external AI APIs, vector databases or unnecessary backend infrastructure.

## Working approach

Approach this as a product-minded founding engineer:

1. Define the small implementation plan.
2. Build the working application using the available development tools.
3. Test searching, viewing, copying, publishing and persistence.
4. Fix any functional or visual issues.
5. Document the architecture, current limitations and the next logical development milestone.

Deliver a genuinely functional, interactive product, not simply a mock-up or a description of how it could be built.`,
};
