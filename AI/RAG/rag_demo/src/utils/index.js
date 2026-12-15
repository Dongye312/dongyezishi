// 工具函数（辅助函数）
import ollama from 'ollama';

function splitText(text, chunkSize = 300, overlap = 50) {
    const chunks = [];
    let i = 0;
    while (i < text.length) {
        const chunk = text.slice(i,i + chunkSize)
        i += chunkSize - overlap;
        chunks.push(chunk)
    }
    return chunks
}

function getEmbedding(text) {
    return ollama.embeddings({
        model: 'nomic-embed-text',
        prompt: text
    })
}

export async function getEmbeddings(text) {
    // 对文本进行切割
    const chunks = splitText(text);  // ['xxx', 'yyy', 'zzz'] 
    const embeddings = await Promise.all(chunks.map((chunk) => getEmbedding(chunk)))
    return embeddings.map((embedding,index) => ({
        vector: embedding.embedding,
        metadata: {text: chunks[index]}
    }))
}     // [{vector: [向量], metadata: {text: '原文'}}]

export async function getVector(text){
    return (await getEmbedding(text)).embedding;
}