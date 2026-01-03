// popup.js

document.addEventListener("DOMContentLoaded", async () => {
  const outputDiv = document.getElementById("output");
  const statusText = document.getElementById("status-text");
  const API_KEY = 'API_KEY';  // Replace with your actual YouTube Data API key
  const API_URL = 'http://127.0.0.1:5000/';

  const updateStatus = (text) => {
    if (statusText) statusText.innerText = text;
  };

  // Get the current tab's URL
  chrome.tabs.query({ active: true, currentWindow: true }, async (tabs) => {
    const url = tabs[0].url;
    const youtubeRegex = /^https:\/\/(?:www\.)?youtube\.com\/watch\?v=([\w-]{11})/;
    const match = url.match(youtubeRegex);

    if (match && match[1]) {
      const videoId = match[1];
      updateStatus(`Fetching comments for ${videoId}...`);

      const comments = await fetchComments(videoId);
      if (comments.length === 0) {
        outputDiv.innerHTML = `
          <div class="card" style="text-align: center; color: var(--text-muted);">
            <p>No comments found for this video.</p>
          </div>`;
        return;
      }

      updateStatus(`Analyzing ${comments.length} comments...`);
      const predictions = await getSentimentPredictions(comments);

      if (predictions) {
        // Clear loader
        outputDiv.innerHTML = '';

        // Process the predictions
        const sentimentCounts = { "1": 0, "0": 0, "-1": 0 };
        const sentimentData = [];
        const totalSentimentScore = predictions.reduce((sum, item) => sum + parseInt(item.sentiment), 0);
        
        predictions.forEach((item) => {
          sentimentCounts[item.sentiment]++;
          sentimentData.push({
            timestamp: item.timestamp,
            sentiment: parseInt(item.sentiment)
          });
        });

        const totalComments = comments.length;
        const uniqueCommenters = new Set(comments.map(comment => comment.authorId)).size;
        const totalWords = comments.reduce((sum, comment) => sum + comment.text.split(/\s+/).filter(word => word.length > 0).length, 0);
        const avgWordLength = (totalWords / totalComments).toFixed(1);
        const avgSentimentScore = (totalSentimentScore / totalComments).toFixed(2);
        const normalizedSentimentScore = (((parseFloat(avgSentimentScore) + 1) / 2) * 10).toFixed(1);

        // UI Helpers
        const renderFilteredComments = (sentimentFilter = null) => {
          const listContainer = document.getElementById('comment-filtered-list');
          if (!listContainer) return;
          
          const filtered = sentimentFilter === null 
            ? predictions.slice(0, 50) 
            : predictions.filter(p => p.sentiment == sentimentFilter).slice(0, 50);

          listContainer.innerHTML = filtered.map((item) => {
            let badgeClass = 'badge-neutral';
            let sentimentLabel = 'Neutral';
            if (item.sentiment == "1") { badgeClass = 'badge-positive'; sentimentLabel = 'Positive'; }
            if (item.sentiment == "-1") { badgeClass = 'badge-negative'; sentimentLabel = 'Negative'; }
            
            return `
            <div class="comment-item">
              <p class="comment-text">${item.comment}</p>
              <div class="comment-meta">
                <span class="badge ${badgeClass}">${sentimentLabel}</span>
                <span style="color: var(--text-muted);">${new Date(item.timestamp).toLocaleDateString()}</span>
              </div>
            </div>`;
          }).join('') || '<p style="text-align:center; padding: 20px; color: var(--text-muted);">No comments found for this filter.</p>';
        };

        const summaryHtml = `
          <div class="section">
            <div class="section-title">Analysis Summary</div>
            <div class="metrics-grid">
              <div class="metric-card">
                <div class="metric-label">Total Comments</div>
                <div class="metric-value">${totalComments}</div>
              </div>
              <div class="metric-card">
                <div class="metric-label">Commenters</div>
                <div class="metric-value">${uniqueCommenters}</div>
              </div>
              <div class="metric-card">
                <div class="metric-label">Avg Length</div>
                <div class="metric-value">${avgWordLength} w</div>
              </div>
              <div class="metric-card">
                <div class="metric-label">Sentiment Score</div>
                <div class="metric-value">${normalizedSentimentScore}/10</div>
              </div>
            </div>
          </div>
        `;

        const filterHtml = `
          <div class="section">
            <div class="section-title">Filter by Sentiment</div>
            <div class="sentiment-filters">
              <div class="filter-box filter-positive" id="filter-pos">
                <span class="filter-count">${sentimentCounts["1"]}</span>
                <span class="filter-label">Positive</span>
              </div>
              <div class="filter-box filter-neutral" id="filter-neu">
                <span class="filter-count">${sentimentCounts["0"]}</span>
                <span class="filter-label">Neutral</span>
              </div>
              <div class="filter-box filter-negative" id="filter-neg">
                <span class="filter-count">${sentimentCounts["-1"]}</span>
                <span class="filter-label">Negative</span>
              </div>
            </div>
          </div>
        `;

        const chartsHtml = `
          <div class="section">
            <div class="section-title">Sentiment Distribution</div>
            <div id="chart-container" class="image-container"></div>
          </div>
          <div class="section">
            <div class="section-title">Sentiment Trend</div>
            <div id="trend-graph-container" class="image-container"></div>
          </div>
          <div class="section">
            <div class="section-title">Word Cloud</div>
            <div id="wordcloud-container" class="image-container"></div>
          </div>
        `;

        const commentsHtml = `
          <div class="section" id="insights-section">
            <div class="section-title">Key Insights</div>
            <div class="comment-list" id="comment-filtered-list"></div>
          </div>`;

        // Apply structure
        outputDiv.innerHTML = summaryHtml + filterHtml + chartsHtml + commentsHtml;

        // Initialize comments
        renderFilteredComments();

        // Add Filter Listeners
        const filters = {
          'filter-pos': '1',
          'filter-neu': '0',
          'filter-neg': '-1'
        };

        Object.keys(filters).forEach(id => {
          document.getElementById(id).addEventListener('click', function() {
            const isActive = this.classList.contains('active');
            
            // Remove active from all
            document.querySelectorAll('.filter-box').forEach(b => b.classList.remove('active'));
            
            if (isActive) {
              renderFilteredComments(null); // Show all if clicking active one
            } else {
              this.classList.add('active');
              renderFilteredComments(filters[id]);
            }
          });
        });

        // Fetch assets sequentially
        await fetchAndDisplayChart(sentimentCounts);
        await fetchAndDisplayTrendGraph(sentimentData);
        await fetchAndDisplayWordCloud(comments.map(comment => comment.text));
      }
    } else {
      outputDiv.innerHTML = `
        <div class="card" style="text-align: center; color: var(--text-muted);">
          <p>Please open a YouTube video to analyze comments.</p>
        </div>`;
    }
  });

  async function fetchComments(videoId) {
    let comments = [];
    let pageToken = "";
    try {
      while (comments.length < 500) {
        const response = await fetch(`https://www.googleapis.com/youtube/v3/commentThreads?part=snippet&videoId=${videoId}&maxResults=100&pageToken=${pageToken}&key=${API_KEY}`);
        const data = await response.json();
        if (data.items) {
          data.items.forEach(item => {
            const commentText = item.snippet.topLevelComment.snippet.textOriginal;
            const timestamp = item.snippet.topLevelComment.snippet.publishedAt;
            const authorId = item.snippet.topLevelComment.snippet.authorChannelId?.value || 'Unknown';
            comments.push({ text: commentText, timestamp: timestamp, authorId: authorId });
          });
        }
        pageToken = data.nextPageToken;
        if (!pageToken) break;
      }
    } catch (error) {
      console.error("Error fetching comments:", error);
    }
    return comments;
  }

  async function getSentimentPredictions(comments) {
    try {
      const response = await fetch(`${API_URL}/predict_with_timestamps`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ comments })
      });
      const result = await response.json();
      if (response.ok) {
        return result;
      } else {
        throw new Error(result.error || 'Error fetching predictions');
      }
    } catch (error) {
      console.error("Error fetching predictions:", error);
      return null;
    }
  }

  async function fetchAndDisplayChart(sentimentCounts) {
    try {
      const response = await fetch(`${API_URL}/generate_chart`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ sentiment_counts: sentimentCounts })
      });
      if (response.ok) {
        const blob = await response.blob();
        const imgURL = URL.createObjectURL(blob);
        const img = document.createElement('img');
        img.src = imgURL;
        document.getElementById('chart-container').appendChild(img);
      }
    } catch (error) {
      console.error("Error fetching chart image:", error);
    }
  }

  async function fetchAndDisplayWordCloud(comments) {
    try {
      const response = await fetch(`${API_URL}/generate_wordcloud`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ comments })
      });
      if (response.ok) {
        const blob = await response.blob();
        const imgURL = URL.createObjectURL(blob);
        const img = document.createElement('img');
        img.src = imgURL;
        document.getElementById('wordcloud-container').appendChild(img);
      }
    } catch (error) {
      console.error("Error fetching word cloud image:", error);
    }
  }

  async function fetchAndDisplayTrendGraph(sentimentData) {
    try {
      const response = await fetch(`${API_URL}/generate_trend_graph`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ sentiment_data: sentimentData })
      });
      if (response.ok) {
        const blob = await response.blob();
        const imgURL = URL.createObjectURL(blob);
        const img = document.createElement('img');
        img.src = imgURL;
        document.getElementById('trend-graph-container').appendChild(img);
      }
    } catch (error) {
      console.error("Error fetching trend graph image:", error);
    }
  }
});
