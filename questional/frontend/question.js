fetch('http://localhost:3001/question')
  .then(response => response.json())  // 格式化数据
  .then(data => {
    // 更新总题目数
    document.querySelector('.totalQuestions').textContent = data.question_list_count;
    // 更新页面上的题目内容
    document.querySelector('.qcard__question').textContent = data.question;
    // 按照正确的排版更新选项和选项内容
    document.querySelector('.options').innerHTML = data.options.map(item => `
      <label class="option">
        <input class="sr-only" type="radio" name="answer" value="${item.label}">
        <span class="option__badge">${item.label}</span>
        <span class="option__text">${item.content}</span>
        <span class="option__radio"></span>
      </label>
    `).join('');
  });

// 我希望点击下一题按钮后跳转到下一道题
  document.getElementById('nextBtn').addEventListener('click', () => {
    window.location.href = '/frontend/question.html';
  });