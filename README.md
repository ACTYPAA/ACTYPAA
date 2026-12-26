# ACTYPAA Website

Website and convention information hub for **ACT Young People in Alcoholics Anonymous (ACTYPAA)**, built with Astro, React and Cloudflare.

The project is designed to provide a straightforward experience for visitors and committee members while keeping hosting and ongoing infrastructure maintenance minimal. The public-facing website is primarily statically generated. Interactive functionality runs only where it is needed, and authorised editors can manage content through a custom administration interface without working directly with Git.

> **Project status:** Under development for the planned ACTYPAA convention. Programme sessions, dates, fundraising examples and other placeholder content are not official event announcements unless confirmed by the committee.

## Features

### Public website

- Responsive ACTYPAA homepage and convention information
- Searchable, filterable React convention programme with locally saved favourite sessions
- Events and fundraising listings with individual Markdown-based pages
- Signup form for convention updates
- Custom 404 page and consistent site-wide branding

### Administration

- Unified React admin dashboard at `/admin/`
- Subscriber listing, search and CSV/JSON exports, backed by Resend Contacts
- Custom Events and Fundraising CMS with post creation, editing, drafts, publishing and deletion
- Markdown editor with preview, metadata fields and generated URL slugs
- GitHub-backed content publishing with file SHA conflict detection
- Cloudflare Access protection and server-side CMS authorisation

The Media Library supports uploading, previewing, describing and selecting artwork within Events and Fundraising. Site Settings now manages approved public text, convention/contact details, social links and the footer note. Convention Programme remains a planned extension.

## Technology

| Area                      | Technology                                               |
| ------------------------- | -------------------------------------------------------- |
| Public website            | [Astro](https://astro.build/)                            |
| Interactive interfaces    | React and TypeScript                                     |
| Content                   | Markdown, Astro content collections and JSON             |
| Hosting and APIs          | Cloudflare Workers and static assets                     |
| Subscriber storage        | Resend Contacts API and Segments                         |
| Editorial source of truth | GitHub repository                                        |
| CMS publishing            | Cloudflare Worker + GitHub App + GitHub Contents API     |
| Access control            | Cloudflare Access with additional server-side CMS checks |
| Validation                | Zod                                                      |

The public website does not require WordPress, PHP or a relational database. Content edits are committed to GitHub and become public after the existing Cloudflare deployment pipeline successfully builds the updated site.

## Quick start

From a repository clone, run `npm ci` followed by `npm run dev`. See the developer guide for Worker-backed functionality and validation.

## About ACTYPAA

ACTYPAA stands for **ACT Young People in Alcoholics Anonymous**. The site supports communication, fellowship, service and convention planning. Content is managed by the committee and should remain consistent with the principles and Traditions of Alcoholics Anonymous.

## Further documentation

- [Documentation index](docs/index.md)
- [Developer quick start](docs/development/getting-started.md)
- [Committee content editing](docs/administration/content.md)
- [Maintenance and handover](docs/operations/handover.md)
- [Documentation audit and verification items](docs/operations/review-notes.md)
