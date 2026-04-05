const GEMINI_MODEL = 'gemini-2.5-flash';
const GEMINI_URL = (key) =>
  `https://generativelanguage.googleapis.com/v1beta/models/${GEMINI_MODEL}:generateContent?key=${key}`;

const PROFILE_DESCRIPTIONS = {
  adhd:     'Content is broken into short, labeled chunks with bullet points and a quick check-in question after each section.',
  dyslexia: 'Content uses short sentences, plain vocabulary, and generous spacing. Technical terms are defined immediately.',
  asd:      'Content is strictly literal with no idioms or metaphors. Ideas are presented in a numbered, logical sequence.',
};

const PROFILE_INSTRUCTIONS = {
  adhd: `You are helping a student with ADHD. Follow these rules strictly:
- Break content into very short, clearly labeled sections with bold headers.
- Each section should contain no more than 3-4 sentences.
- Use bullet points instead of paragraphs wherever possible.
- Add a brief one-sentence "Check-in:" prompt at the end of each section to reinforce understanding.
- Keep language energetic and direct. Avoid long preambles.`,

  dyslexia: `You are helping a student with dyslexia. Follow these rules strictly:
- Use short, simple sentences. One idea per sentence.
- Use bullet points and numbered lists instead of dense paragraphs.
- Avoid complex or uncommon vocabulary. If a technical term must be used, immediately define it in plain language.
- Use generous spacing between ideas.
- Keep structure predictable and consistent throughout.`,

  asd: `You are helping a student with autism spectrum disorder (ASD). Follow these rules strictly:
- Use literal, direct, and unambiguous language only.
- Do not use idioms, metaphors, sarcasm, or figurative speech.
- Present information in a clear, logical sequence with numbered steps or headers.
- Be explicit, do not assume the reader will infer implied meaning.
- Keep tone neutral and factual.`,
};

// Holds context
let sessionContext = null;

// Profile description under dropdown
document.getElementById('profile').addEventListener('change', function () {
  const desc = document.getElementById('profile-desc');
  desc.textContent = PROFILE_DESCRIPTIONS[this.value] || '';
});

// Copy button
document.querySelectorAll('.copy-btn').forEach((btn) => {
  btn.addEventListener('click', function () {
    const box = document.getElementById(this.dataset.target);
    navigator.clipboard.writeText(box.innerText).then(() => {
      const original = this.textContent;
      this.textContent = 'Copied!';
      setTimeout(() => { this.textContent = original; }, 1500);
    });
  });
});

// Gemini API calls
async function callGemini(apiKey, prompt) {
  const response = await fetch(GEMINI_URL(apiKey), {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      contents: [{ parts: [{ text: prompt }] }],
    }),
  });

  if (!response.ok) {
    const err = await response.json().catch(() => ({}));
    throw new Error(err?.error?.message || `HTTP ${response.status}`);
  }

  const data = await response.json();
  return data.candidates?.[0]?.content?.parts?.[0]?.text ?? '';
}

// Markdown Rendering
// Gemini returned markdown even when asked not to so this is neccessary 
function renderMarkdown(text) {
  return text
    .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
    .replace(/\*\*(.+?)\*\*/g, '<strong>$1</strong>')
    .replace(/\*(.+?)\*/g, '<em>$1</em>')
    .replace(/^#{1,3} (.+)$/gm, '<strong>$1</strong>')
    .replace(/^[-*] (.+)$/gm, '• $1')
    .replace(/\n/g, '<br />');
}

// API does not reply instantly so loading is required
function setState(boxes, state, text = '') {
  const styles = {
    loading: { color: '#888', fontStyle: 'italic' },
    content: { color: '#222', fontStyle: 'normal' },
    error:   { color: '#c0392b', fontStyle: 'italic' },
  };
  boxes.forEach((box) => {
    Object.assign(box.style, styles[state]);
    if (state === 'content') {
      box.innerHTML = renderMarkdown(text);
    } else {
      box.textContent = state === 'loading' ? 'Loading...' : `Error: ${text}`;
    }
  });
}

// Generates the API request
async function handleGenerate() {
  const apiKey  = document.getElementById('api-key').value.trim();
  const profile = document.getElementById('profile').value;
  const notes   = document.getElementById('notes').value.trim();

  const summaryBox   = document.getElementById('output-summary');
  const questionsBox = document.getElementById('output-questions');

  if (!apiKey)  { alert('Please enter your Gemini API key.');          return; }
  if (!profile) { alert('Please select a learning profile.');           return; }
  if (!notes)   { alert('Please paste some notes or reading material.'); return; }

  const generateBtn = document.getElementById('btn-generate');
  generateBtn.disabled = true;
  setState([summaryBox, questionsBox], 'loading');

  const profileInstruction = PROFILE_INSTRUCTIONS[profile];
 
  const prompt = 
  
`${profileInstruction}

You will be given a student's notes or reading material. Produce two clearly separated sections:

SECTION 1 - CONCEPT SUMMARY:
Summarize the key concepts from the notes, adapted to the learning style described above.

SECTION 2 - PRACTICE QUESTIONS:
Write 3–5 practice questions that test understanding of the material, adapted to the learning style described above.

---
NOTES:
${notes}
---

Respond with exactly these two section headers followed by the content:
CONCEPT SUMMARY:
[your summary here]

PRACTICE QUESTIONS:
[your questions here]`;

  try {
    const raw = await callGemini(apiKey, prompt);

    const summaryMatch   = raw.match(/CONCEPT SUMMARY:\s*([\s\S]*?)(?=(?:SECTION\s*2\s*[—\-]\s*)?PRACTICE QUESTIONS:|$)/i);
    const questionsMatch = raw.match(/PRACTICE QUESTIONS:\s*([\s\S]*)/i);

    setState([summaryBox],   'content', summaryMatch?.[1]?.trim()   || raw);
    setState([questionsBox], 'content', questionsMatch?.[1]?.trim() || '(Could not parse - see summary box for full response)');

    sessionContext = { apiKey, profileInstruction, notes };

  } catch (err) {
    setState([summaryBox, questionsBox], 'error', err.message);
  } finally {
    generateBtn.disabled = false;
  }
}

async function handleAsk() {
  const question  = document.getElementById('question').value.trim();
  const answerBox = document.getElementById('output-answer');

  if (!question) { alert('Please enter a question.'); return; }
  if (!sessionContext) {
    alert('Please generate a study guide first so I have context for your question.');
    return;
  }

  const askBtn = document.getElementById('btn-ask');
  askBtn.disabled = true;
  setState([answerBox], 'loading');

  const { apiKey, profileInstruction, notes } = sessionContext;

  const prompt = `${profileInstruction}

A student has read the following material and has a follow-up question. Answer the question based on the material, adapted to the learning style described above.

---
MATERIAL:
${notes}
---

STUDENT QUESTION:
${question}

Provide a clear, adapted answer.`;

  try {
    const answer = await callGemini(apiKey, prompt);
    setState([answerBox], 'content', answer.trim());
  } catch (err) {
    setState([answerBox], 'error', err.message);
  } finally {
    askBtn.disabled = false;
  }
}

document.getElementById('btn-generate').addEventListener('click', handleGenerate);
document.getElementById('btn-ask').addEventListener('click', handleAsk);
