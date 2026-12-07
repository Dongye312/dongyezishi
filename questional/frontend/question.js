// 向后端发请求获取题目数据
function getQuestion() {
  fetch('http://localhost:3001/question')
    .then(response => response.json())
    .then(data => {
      console.log(data);
      // 将data中的title展示到页面上id为questionText的元素中
      document.getElementById('questionText').textContent = data.title;
      // 将data中的options展示到页面上id为options的元素中
      const optionsEl = document.getElementById('options');
      optionsEl.innerHTML = '';
      data.options.forEach(option => {
        const optionElement = document.createElement('label');
        optionElement.className = 'option';

        const input = document.createElement('input');
        input.className = 'sr-only';
        input.type = 'radio';
        input.name = 'answer';
        input.value = option.id;

        const badge = document.createElement('span');
        badge.className = 'option__badge';
        badge.textContent = option.label;

        const text = document.createElement('span');
        text.className = 'option__text';
        text.textContent = option.content;

        const radio = document.createElement('span');
        radio.className = 'option__radio';
        radio.setAttribute('aria-hidden', 'true');

        optionElement.append(input, badge, text, radio);
        optionsEl.appendChild(optionElement);
      });
    });
}
getQuestion()

// 当前题目选中一个选项后，下一题按钮要可被点击
const nextBtn = document.getElementById('nextBtn');
// 监听options中的radio选中事件
const optionsEl = document.getElementById('options');
optionsEl.addEventListener('change', (e) => {
  if (e.target.tagName === 'INPUT' && e.target.name === 'answer') {
    nextBtn.disabled = false;
  }
});


// 点击下一题按钮，将当前这道题的用户选中的答案传给后端
// 并获取下一道题
nextBtn.addEventListener('click', () => {
  // 获取用户选中的答案
  const selectedAnswer = document.querySelector('input[name="answer"]:checked');
  if (!selectedAnswer) {
    alert('请选择答案');
    return;
  }
  // console.log(selectedAnswer.value);

  // 将当前的用户选中的答案传给后端
  fetch(`http://localhost:3001/answer?answer=${selectedAnswer.value}`)
    .then(response => response.json())
    .then(data => {
      console.log(data);
      // 获取下一道题
      getQuestion()
    })


});