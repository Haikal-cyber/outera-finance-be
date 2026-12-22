---
name: outera-api
description: Design and implement outera REST APIs consistently with existing NestJS controllers, DTOs, authentication, validation, response formats, and backward compatibility.
---

# outera API

## Before Creating an Endpoint

Inspect similar endpoints first.

Determine:

- HTTP method
- route naming
- authentication
- authorization
- DTO pattern
- validation
- response format
- error handling
- pagination conventions

Do not invent a new API style if an existing pattern exists.

## Controller

Controllers should remain thin.

Preferred:

Controller
→ Service

Avoid:

Controller
→ complex business logic
→ multiple database operations

## DTO

Use DTOs for validated input.

Validate:

- required fields
- data types
- enums
- ranges
- formats

Never trust client input.

## Authentication

Use the existing authentication mechanism.

Do not implement a second authentication system.

Inspect guards, decorators, JWT strategy, and current role/permission handling before changing authorization.

## Response

Preserve existing response conventions.

Do not change:

- field names
- status codes
- response structure

unless explicitly required.

## Pagination

For list endpoints, follow the existing pagination convention.

Avoid returning unlimited records.

## Error Handling

Use appropriate NestJS HTTP exceptions and project conventions.

Do not expose internal errors.

## Verification

Test:

- success path
- validation failure
- unauthorized request
- forbidden request where applicable
- not found
- business-rule failures
- pagination edge cases