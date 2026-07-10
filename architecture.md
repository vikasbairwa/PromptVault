# Architecture Design Document (ADD)

## Project: PromptVault (AI Prompt Manager Chrome Extension)
**Version:** 1.0 (Phase 1)  
**Status:** Approved  
**Date:** June 2026  

---

## 1. System Overview

PromptVault is a high-performance, local-first Chrome Extension designed to allow users to capture, organize, and seamlessly inject AI prompts directly into leading LLM interfaces (ChatGPT, Claude, Gemini). 

Phase 1 follows a **decentralized, backendless, client-side architecture** built upon Google Chrome's Manifest V3 platform. By keeping all compute, storage, and text-matching local to the user's browser runtime, the system maximizes data security, eliminates network latency, and operates with zero cloud infrastructure overhead.

   ┌────────────────────────────────────────────────────────┐
   │                 HOST BROWSER WINDOW                    │
   │                                                        │
   │  ┌────────────────────────┐    ┌────────────────────┐  │
   │  │    DOM CONTEXT TABS    │    │ EXTENSION RUNTIME  │  │
   │  │ (ChatGPT/Claude/Gemini)│    │                    │  │
   │  │                        │    │ ┌────────────────┐ │  │
   │  │ ┌────────────────────┐ │    │ │  Popup Script  │ │  │
   │  │ │   Content Script   │ │    │ │ (React View UI)│ │  │
   │  │ │ (Shadow DOM Layer) │ │    │ └────────┬───────┘ │  │
   │  │ └─────────▲──────────┘ │    └──────────┼─────────┘  │
   └───┼──────────┼────────────┼───────────────┼────────────┘
       │          │            │               │             
       │ Message  │ DOM        │ Message       │ Message     
       │ Channels │ Injections │ Channels      │ Channels    
       ▼          ▼            ▼               ▼             
 ┌──────────────────────────────────────────────────┐        
 │            BACKGROUND SERVICE WORKER             │        
 │       (Manifest V3 Central Event Daemon)         │        
 └────────────────────────┬─────────────────────────┘        
                          │                                  
                          ▼                                  
 ┌──────────────────────────────────────────────────┐        
 │                 BROWSER STORAGE                  │        
 │   ┌────────────────────────┬───────────────────┐ │        
 │   │  chrome.storage.local  │chrome.storage.sync│ │        
 │   │    (Prompt JSONs)      │(Settings/Metadata)│ │        
 │   └────────────────────────┴───────────────────┘ │        
 └──────────────────────────────────────────────────┘        

---

## 2. Core Architectural Components

The extension is partitioned into isolated contexts that communicate via standard Chrome runtime asynchronous messaging channels:

### 2.1 Content Script Layer
* **Role:** Operates inside the execution context of the target AI tabs. It inspects the page DOM, binds interface elements, and hooks into native form loops.
* **Isolation (Shadow DOM):** To prevent style leakage from the extension into the host application (and vice versa), the injected interactive elements (e.g., prompt trigger badges, overlay sidebars) are encapsulated inside a custom browser `Shadow DOM` tree.
* **Tech Stack:** TypeScript, React (lightweight components), Tailwind CSS (scoped with a CSS layout prefix like `.pv-scoped`).

### 2.2 Background Service Worker
* **Role:** Acts as the main orchestration engine and state daemon. It runs under Chrome's non-persistent event loop model. It listens for system-wide lifecycles, global keyboard short-cuts, context menu actions, and mediates long-running processes.
* **Tech Stack:** Pure TypeScript, Event-driven architecture.

### 2.3 Extension Popup View
* **Role:** The primary dashboard interface displayed when a user clicks the extension icon in the toolbar. This allows library-wide bulk edits, variable template compilation, and advanced searching.
* **Tech Stack:** React 19, Lucide-React Icons, Tailwind CSS.

---

## 3. Tech Stack Specification

| Tier / Layer | Technology Chosen | Architecture Justification |
| :--- | :--- | :--- |
| **Extension Standard** | Chrome Manifest V3 (MV3) | Mandated browser protocol ensuring long-term API compliance, using declarative web requests and ephemeral service workers instead of background pages. |
| **Language** | TypeScript (Strict Mode) | Imposes type safety across complex JSON payloads, background message schemas, and prevents structural breaking changes on DOM binding selectors. |
| **UI Framework** | React 18 / 19 | Provides dynamic view rendering for list mutations, folder tree management, and reactive forms for bracket templates (`{{variable}}`). |
| **Styling** | Tailwind CSS | Utility-first compile-time CSS generator that minimizes asset size and ensures styling consistency via localized variables. |
| **Bundler & Build Tool**| Vite | Handles lightning-fast module replacement during development and orchestrates strict multi-page compilation (Popup, Content, Worker chunks) during build. |
| **Local Search Engine** | Fuse.js / Orama | Client-side, zero-dependency fuzzy text matcher. Executes structural substring lookups across large text corpora locally in $<15\text{ms}$. |

---

## 4. Data Layer & Storage Strategy

Phase 1 relies strictly on standard storage mechanisms provided by the Chromium engine. Data structures are normalized to optimize access patterns.

               ┌──────────────────────────────────┐
               │        DATA ORCHESTRATION        │
               └─────────────────┬────────────────┘
                                 │
               ┌─────────────────┴─────────────────┐
               ▼                                   ▼
  ┌─────────────────────────┐         ┌─────────────────────────┐
  │  chrome.storage.local   │         │  chrome.storage.sync    │
  ├─────────────────────────┤         ├─────────────────────────┤
  │ Max Capacity: ~Unlimited│         │ Max Capacity: ~100 KB   │
  │ Scope: Local Device Only│         │ Scope: Cross-Device Sync│
  ├─────────────────────────┤         ├─────────────────────────┤
  │ • Prompt Blobs (JSON)   │         │ • System Preferences    │
  │ • Snippet Formats       │         │ • Folder Configurations │
  │ • Tag Glossaries        │         │ • User Favorites Keys   │
  └─────────────────────────┘         └─────────────────────────┘

### 4.1 Schema Definition (TypeScript Interface)

```typescript
interface IPrompt {
  id: string;              // UUID v4 format
  title: string;           // Display header
  content: string;         // Raw prompt text including template engines e.g. {{variable}}
  variables: string[];     // Pre-parsed list of keys identified in content
  tags: string[];          // Flattened organization metadata labels
  folderId: string | null; // Structural hierarchy identifier
  createdAt: number;       // Unix epoch milliseconds timestamp
  updatedAt: number;       // Last modification timestamp
}

interface IFolder {
  id: string;              // Unique identifier
  name: string;            // Display title
  parentId: string | null; // Nested folder reference for recursive trees
}

interface IUserSettings {
  theme: 'light' | 'dark' | 'system';
  shortcutKeys: string;
  favoritePromptIds: string[];
}
5. Sequence Flows & Messaging Protocols5.1 Scenario A: Inline Prompt Selection and InjectionThis workflow captures how a user selects a prompt template from the floating inline widget and pushes it directly into ChatGPT/Claude text input areas.Content Script (Shadow DOM)       Background Worker         chrome.storage.local
           │                             │                           │
           │ 1. User clicks saved item   │                           │
           ├────────────────────────────►│                           │
           │    Request: 'getPrompt'     │                           │
           │    Payload: { id }          │ 2. Fetch binary payload   │
           │                             ├──────────────────────────►│
           │                             │◄──────────────────────────┤
           │                             │    Returns IPrompt Object │
           │ 3. Asynchronous Resolution  │                           │
           │◄────────────────────────────┤                           │
           │    Response: { promptObj }  │                           │
           │                             │                           │
           │ 4. Local Evaluation:        │                           │
           │    Does prompt have {{}}?   │                           │
           │    - If No: Inject to DOM   │                           │
           │    - If Yes: Prompt Form UI │                           │
           ▼                             ▼                           ▼
5.2 Scenario B: Local Parsing & Compiling Variable TemplatesWhen a template containing brackets ({{context_text}}) is invoked, execution intercepts the injection layer to request interactive parameter fills:Extraction: Content script regular expression evaluates strings: /\{\{(.+?)\}\}/g.UI Generation: Dynamic state generates text fields inside the Shadow DOM corresponding to each matched key.Compilation: Once the user fills the form elements and clicks "Confirm", the placeholder tokens are systematically replaced via JavaScript mapping functions:$$\text{Compiled String} = \text{Template Content}.\text{replace}(\text{Key}, \text{User Value})$$DOM Injection: The fully constructed plaintext string is loaded into the host target text input container. A simulated input or change event is systematically dispatched so the host react context intercepts the payload update cleanly.6. Key Non-Functional Considerations6.1 DOM Resiliency (Anti-Fragility Layer)AI platforms use highly dynamic compilation models resulting in unpredictable class updates (e.g., .cl-input-wrapper-xyz). To prevent routine interface breakage, PromptVault uses Semantic Element Traversal:Scopes target zones using native structural DOM queries: textarea[id*="prompt"], div[contenteditable="true"], and role="textbox".Employs background mutation detection routines that track interface changes without causing structural interface lag.6.2 Data Security and Zero-Trust ComplianceNo Telemetry Injection: Phase 1 contains no remote external script injections. All calculations remain inside the extension environment.Content Security Policy (CSP): The extension configuration implements a restrictive sandbox block policy:JSON"content_security_policy": {
  "extension_pages": "script-src 'self'; object-src 'self';"
}
This restricts arbitrary cross-site script executions (eval) and blocks arbitrary web resource manipulation pipelines completely.