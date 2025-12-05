// ==================== CONFIGURATION ====================
const API_BASE_URL = "http://localhost:3000/api"; // Change this to your actual backend URL

// ==================== STATE MANAGEMENT ====================
const state = {
    books: [],
    users: {},
    currentUser: null,
    isLoading: false,
    error: null
};

let booksData = [];
let currentPage = 1;
const rowsPerPage = 5;
let currentSort = { key: '', order: '' };
let isLoggedIn = false;
let isAdmin = false;
let userInitial = "";

// ==================== UTILITY FUNCTIONS ====================

function setErrorMessage(elementId, message) {
    document.getElementById(elementId).textContent = message;
}

function showNotification(message, type = 'info') {
    const notification = document.createElement('div');
    notification.className = `notification ${type}`;
    notification.textContent = message;
    document.body.appendChild(notification);

    setTimeout(() => {
        notification.classList.add('show');
    }, 100);

    setTimeout(() => {
        notification.classList.remove('show');
        setTimeout(() => {
            document.body.removeChild(notification);
        }, 300);
    }, 3000);
}

function showLoading() {
    if (document.querySelector('.loading-overlay')) return;

    const overlay = document.createElement('div');
    overlay.className = 'loading-overlay';
    overlay.innerHTML = '<div class="loading"></div>';
    document.body.appendChild(overlay);
}

function hideLoading() {
    const overlay = document.querySelector('.loading-overlay');
    if (overlay) {
        document.body.removeChild(overlay);
    }
}

async function apiCall(endpoint, options = {}) {
    const token = localStorage.getItem('token');
    const defaultOptions = {
        headers: {
            'Content-Type': 'application/json',
            ...(token && { 'Authorization': `Bearer ${token}` }),
            ...options.headers
        }
    };

    try {
        const response = await fetch(`${API_BASE_URL}${endpoint}`, {
            ...defaultOptions,
            ...options
        });

        if (!response.ok) {
            const errorData = await response.json().catch(() => ({}));
            throw new Error(errorData.message || `HTTP error! status: ${response.status}`);
        }

        return await response.json();
    } catch (error) {
        console.error(`API Error (${endpoint}):`, error);
        throw error;
    }
}

// ==================== AUTHENTICATION FUNCTIONS ====================

async function loginUser(email, password) {
    try {
        showLoading();
        const data = await apiCall('/auth/login', {
            method: 'POST',
            body: JSON.stringify({ email, password })
        });

        localStorage.setItem('token', data.token);
        localStorage.setItem('user', JSON.stringify(data.user));

        state.currentUser = data.user;
        isLoggedIn = true;
        isAdmin = data.user.role === 'admin';
        userInitial = data.user.email.charAt(0);

        updateNav();
        showNotification('Login successful!', 'success');
        showPage("home");

        return data;
    } catch (error) {
        showNotification(error.message || 'Login failed', 'error');
        throw error;
    } finally {
        hideLoading();
    }
}

async function registerUser(userData) {
    try {
        showLoading();
        const data = await apiCall('/auth/register', {
            method: 'POST',
            body: JSON.stringify(userData)
        });

        showNotification('Registration successful! Please login.', 'success');
        return data;
    } catch (error) {
        showNotification(error.message || 'Registration failed', 'error');
        throw error;
    } finally {
        hideLoading();
    }
}

async function updateUserProfile(profileData) {
    try {
        showLoading();
        const data = await apiCall('/users/profile', {
            method: 'PUT',
            body: JSON.stringify(profileData)
        });

        state.currentUser = { ...state.currentUser, ...data.user };
        localStorage.setItem('user', JSON.stringify(state.currentUser));

        showNotification('Profile updated successfully!', 'success');
        return data;
    } catch (error) {
        showNotification(error.message || 'Profile update failed', 'error');
        throw error;
    } finally {
        hideLoading();
    }
}

function logoutUser() {
    localStorage.removeItem('token');
    localStorage.removeItem('user');
    state.currentUser = null;
    isLoggedIn = false;
    isAdmin = false;
    userInitial = "";

    updateNav();
    showNotification('Logged out successfully', 'info');
    showPage("home");
}

function checkAuthStatus() {
    const token = localStorage.getItem('token');
    const userData = localStorage.getItem('user');

    if (token && userData) {
        try {
            state.currentUser = JSON.parse(userData);
            isLoggedIn = true;
            isAdmin = state.currentUser.role === 'admin';
            userInitial = state.currentUser.email.charAt(0);
            updateNav();
        } catch (error) {
            console.error('Error parsing user data:', error);
            logoutUser();
        }
    }
}

// ==================== BOOKS FUNCTIONS ====================

async function fetchBooks() {
    try {
        showLoading();
        const data = await apiCall('/books');
        state.books = data.books || [];
        booksData = [...state.books];
        renderTable();
        renderPagination();
        return data;
    } catch (error) {
        console.error("Error fetching books:", error);
        document.querySelector("#booksTable tbody").innerHTML =
            `<tr><td colspan="5">Failed to load books. Please try again later.</td></tr>`;
        throw error;
    } finally {
        hideLoading();
    }
}

async function borrowBook(bookId) {
    if (!isLoggedIn) {
        showNotification("Please login to borrow books.", 'error');
        return;
    }

    try {
        showLoading();
        await apiCall(`/books/${bookId}/borrow`, {
            method: 'POST'
        });

        showNotification('Book borrowed successfully!', 'success');
        await fetchBooks(); // Refresh books data
        if (isAdmin) {
            await fetchAdminData();
        }
    } catch (error) {
        showNotification(error.message || 'Failed to borrow book', 'error');
    } finally {
        hideLoading();
    }
}

async function returnBook(bookId) {
    try {
        showLoading();
        await apiCall(`/books/${bookId}/return`, {
            method: 'POST'
        });

        showNotification('Book returned successfully!', 'success');
        await fetchBooks(); // Refresh books data
        if (isAdmin) {
            await fetchAdminData();
        }
    } catch (error) {
        showNotification(error.message || 'Failed to return book', 'error');
    } finally {
        hideLoading();
    }
}

// ==================== ADMIN FUNCTIONS ====================

async function fetchAdminData() {
    if (!isAdmin) return;

    try {
        showLoading();
        const [membersData, booksData, statsData] = await Promise.all([
            apiCall('/admin/members'),
            apiCall('/admin/books'),
            apiCall('/admin/stats')
        ]);

        // Update admin dashboard
        updateAdminStats(statsData);
        renderAdminMembers(membersData.members || []);
        renderAdminBooks(booksData.books || []);

    } catch (error) {
        console.error('Error fetching admin data:', error);
        showNotification('Failed to load admin data', 'error');
    } finally {
        hideLoading();
    }
}

async function updateAdminStats(stats) {
    document.getElementById("statMembers").textContent = `${stats.totalMembers || 0} Members`;
    document.getElementById("statBooks").textContent = `${stats.totalBooks || 0} Books`;
    document.getElementById("statReturns").textContent = `${stats.pendingReturns || 0} Pending`;
    document.getElementById("statTopBook").textContent = stats.mostBorrowedBook || 'No Data';
}

// ==================== UI UPDATE FUNCTIONS ====================

function updateNav() {
    const authLinks = document.getElementById('authLinks');
    const userLinks = document.getElementById('userLinks');
    const profileAvatar = document.getElementById('profile-avatar');
    const profileInitial = document.getElementById('profile-initial');
    const navMember = document.getElementById("navMember");
    const navAdmin = document.getElementById("navAdmin");

    if (isLoggedIn) {
        authLinks.classList.add('hidden');
        userLinks.classList.remove('hidden');
        profileAvatar.classList.remove('hidden');

        if (userInitial) {
            profileInitial.textContent = userInitial.toUpperCase();
        } else {
            profileInitial.textContent = 'U';
        }

        if (isAdmin) {
            navAdmin.classList.remove("hidden");
            navMember.classList.add("hidden");
        } else {
            navMember.classList.remove("hidden");
            navAdmin.classList.add("hidden");
        }
    } else {
        authLinks.classList.remove('hidden');
        userLinks.classList.add('hidden');
        profileAvatar.classList.add('hidden');
        navMember.classList.add("hidden");
        navAdmin.classList.add("hidden");
        profileInitial.textContent = '';
    }
}

function updateProfilePage() {
    if (!state.currentUser) return;

    document.getElementById("profileUsername").textContent = state.currentUser.username || "N/A";
    document.getElementById("profileEmail").textContent = state.currentUser.email || "N/A";
    document.getElementById("profileDate").textContent = state.currentUser.memberSince || "N/A";
    document.getElementById("profileBooks").textContent = state.currentUser.borrowedBooksCount || 0;
    document.getElementById("profileTotalFines").textContent = (state.currentUser.totalFines || 0).toFixed(2);
}

function renderTable() {
    const tbody = document.querySelector("#booksTable tbody");
    tbody.innerHTML = "";

    const start = (currentPage - 1) * rowsPerPage;
    const end = start + rowsPerPage;
    const pageData = booksData.slice(start, end);

    if (pageData.length === 0) {
        tbody.innerHTML = `<tr><td colspan="5">No books found. Try a different search term.</td></tr>`;
        return;
    }

    pageData.forEach(book => {
        const tr = document.createElement("tr");
        const availableCopies = book.availableCopies || 0;

        let actionHtml = "";
        if (isLoggedIn && !isAdmin) {
            if (availableCopies > 0) {
                actionHtml = `
                    <button class="admin-btn" onclick="borrowBook(${book.id})">
                        Borrow
                    </button>
                `;
            } else {
                actionHtml = `
                    <button class="admin-btn" onclick="joinWaitingList(${book.id})"
                            ${book.waitingList && book.waitingList.length >= book.totalCopies ? 'disabled' : ''}>
                        ${book.waitingList && book.waitingList.length >= book.totalCopies ? 'Waiting Full' : 'Reserve (Waiting List)'}
                    </button>
                `;
            }
        } else if (isLoggedIn && isAdmin) {
            actionHtml = `
                <button class="admin-btn btn-edit" onclick="editBook(${book.id})">Edit</button>
                <button class="admin-btn btn-delete" onclick="deleteBook(${book.id})">Delete</button>
            `;
        }

        tr.innerHTML = `
            <td>${book.title}</td>
            <td>${book.author}</td>
            <td>${book.category}</td>
            <td>
                <span class="${availableCopies > 0 ? 'status-available' : 'status-borrowed'}">
                    ${availableCopies > 0 ? availableCopies + " Available" : "All Copies Borrowed"}
                </span>
            </td>
            <td>${actionHtml}</td>
        `;

        tbody.appendChild(tr);
    });
}

function renderPagination() {
    const paginationDiv = document.getElementById("pagination");
    paginationDiv.innerHTML = "";

    const totalPages = Math.ceil(booksData.length / rowsPerPage);
    for (let i = 1; i <= totalPages; i++) {
        const btn = document.createElement("button");
        btn.textContent = i;
        btn.classList.toggle("active", i === currentPage);
        btn.addEventListener("click", () => {
            currentPage = i;
            renderTable();
            renderPagination();
        });
        paginationDiv.appendChild(btn);
    }
}

function searchBooks() {
    const query = document.getElementById("searchInput").value.toLowerCase();
    currentPage = 1;
    booksData = state.books.filter(book =>
        book.title.toLowerCase().includes(query) ||
        book.author.toLowerCase().includes(query) ||
        book.category.toLowerCase().includes(query)
    );
    renderTable();
    renderPagination();
}

function sortBooks(key) {
    const order = currentSort.key === key && currentSort.order === 'asc' ? 'desc' : 'asc';
    booksData.sort((a, b) => {
        if (a[key] < b[key]) return order === 'asc' ? -1 : 1;
        if (a[key] > b[key]) return order === 'asc' ? 1 : -1;
        return 0;
    });

    currentSort = { key, order };
    document.querySelectorAll("th").forEach(th => th.classList.remove("sort-asc", "sort-desc"));
    document.querySelector(`th[data-key="${key}"]`).classList.add(order === 'asc' ? 'sort-asc' : 'sort-desc');

    renderTable();
}

// ==================== PAGE NAVIGATION ====================

function showPage(page, e = null) {
    if (e) e.preventDefault();

    // Hide all sections
    const allSections = [
        document.querySelector(".hero"),
        document.querySelector(".container"),
        document.querySelector("footer"),
        document.getElementById("loginPage"),
        document.getElementById("registerPage"),
        document.getElementById("editProfilePage"),
        document.getElementById("member"),
        document.getElementById("admin"),
        document.getElementById("memberFullView")
    ];

    const containerSections = document.querySelectorAll(".container > section");

    allSections.forEach(section => {
        if (section) section.classList.add("hidden");
    });
    containerSections.forEach(section => section.classList.add("hidden"));

    // Show requested page
    switch (page) {
        case "home":
            document.querySelector(".hero").classList.remove("hidden");
            document.querySelector(".container").classList.remove("hidden");
            document.querySelector("footer").classList.remove("hidden");
            document.querySelector(".features").classList.remove("hidden");
            document.querySelector(".search-section").classList.remove("hidden");
            document.getElementById("catalog").classList.remove("hidden");
            renderTable();
            renderPagination();
            break;

        case "catalog":
            document.querySelector(".container").classList.remove("hidden");
            document.querySelector("footer").classList.remove("hidden");
            document.querySelector(".search-section").classList.remove("hidden");
            document.getElementById("catalog").classList.remove("hidden");
            break;

        case "about":
            document.querySelector(".container").classList.remove("hidden");
            document.querySelector("footer").classList.remove("hidden");
            document.getElementById("about").classList.remove("hidden");
            break;

        case "contact":
            document.querySelector(".container").classList.remove("hidden");
            document.querySelector("footer").classList.remove("hidden");
            document.getElementById("contact").classList.remove("hidden");
            break;

        case "login":
            document.getElementById("loginPage").classList.remove("hidden");
            document.querySelector("footer").classList.remove("hidden");
            break;

        case "register":
            document.getElementById("registerPage").classList.remove("hidden");
            document.querySelector("footer").classList.remove("hidden");
            break;

        case "profile":
            if (isLoggedIn) {
                updateProfilePage();
                document.querySelector(".container").classList.remove("hidden");
                document.querySelector("footer").classList.remove("hidden");
                document.getElementById("profilePage").classList.remove("hidden");
            } else {
                showPage("login");
            }
            break;

        case "edit":
            if (isLoggedIn) {
                document.getElementById("editUsername").value = state.currentUser.username;
                document.getElementById("editEmail").value = state.currentUser.email;
                document.getElementById("editProfilePage").classList.remove("hidden");
                document.querySelector("footer").classList.remove("hidden");
            } else {
                showPage("login");
            }
            break;

        case "member":
            if (isLoggedIn && !isAdmin) {
                document.querySelector(".container").classList.remove("hidden");
                document.querySelector("footer").classList.remove("hidden");
                document.querySelectorAll(".container > section").forEach(sec => sec.classList.add("hidden"));
                document.getElementById("member").classList.remove("hidden");
                updateMemberDashboard();
            } else {
                showPage("home");
            }
            break;

        case "admin":
            if (isLoggedIn && isAdmin) {
                document.querySelector(".container").classList.remove("hidden");
                document.querySelector("footer").classList.remove("hidden");
                document.querySelectorAll(".container > section").forEach(sec => sec.classList.add("hidden"));
                document.getElementById("admin").classList.remove("hidden");
                fetchAdminData();
            } else {
                showPage("home");
            }
            break;
    }
}

// ==================== EVENT LISTENERS ====================

document.addEventListener('DOMContentLoaded', function() {
    // Check authentication status on page load
    checkAuthStatus();

    // Fetch books on page load
    fetchBooks();

    // Navigation
    document.getElementById("navHome").addEventListener("click", (e) => showPage("home", e));
    document.getElementById("navCatalog").addEventListener("click", (e) => showPage("catalog", e));
    document.getElementById("navAbout").addEventListener("click", (e) => showPage("about", e));
    document.getElementById("navContact").addEventListener("click", (e) => showPage("contact", e));
    document.getElementById("navLogin").addEventListener("click", (e) => showPage("login", e));
    document.getElementById("navLogout").addEventListener("click", logoutUser);
    document.getElementById("profile-initial").addEventListener("click", (e) => showPage("profile", e));
    document.getElementById("navMember").addEventListener("click", (e) => showPage("member", e));
    document.getElementById("navAdmin").addEventListener("click", (e) => showPage("admin", e));

    // Auth forms
    document.getElementById("switchToRegister").addEventListener("click", (e) => showPage("register", e));
    document.getElementById("switchToLogin").addEventListener("click", (e) => showPage("login", e));

    // Profile
    document.getElementById("editProfileBtn").addEventListener("click", (e) => showPage("edit", e));
    document.getElementById("cancelEditBtn").addEventListener("click", (e) => showPage("profile", e));

    // Search and sorting
    document.getElementById("searchBtn").addEventListener("click", searchBooks);
    document.getElementById("searchInput").addEventListener("keypress", function (e) {
        if (e.key === 'Enter') searchBooks();
    });
    document.querySelectorAll("th").forEach(th => {
        th.addEventListener("click", () => sortBooks(th.dataset.key));
    });

    // Form submissions
    document.getElementById("loginForm").addEventListener("submit", handleLogin);
    document.getElementById("registerForm").addEventListener("submit", handleRegister);
    document.getElementById("editProfileForm").addEventListener("submit", handleEditProfile);

    // Admin tabs
    document.querySelectorAll(".tab-btn").forEach(btn => {
        btn.addEventListener("click", () => {
            document.querySelectorAll(".tab-btn").forEach(b => b.classList.remove("active"));
            btn.classList.add("active");

            document.querySelectorAll(".admin-tab-content").forEach(sec => sec.classList.add("hidden"));
            document.getElementById(btn.dataset.tab).classList.remove("hidden");
        });
    });

    // Show home page by default
    showPage("home");
});

// ==================== FORM HANDLERS ====================

async function handleLogin(e) {
    e.preventDefault();

    let valid = true;
    const email = document.getElementById("loginEmail").value.trim();
    const password = document.getElementById("loginPassword").value.trim();

    setErrorMessage("loginEmailError", "");
    setErrorMessage("loginPasswordError", "");

    if (email === "") {
        setErrorMessage("loginEmailError", "Email is required.");
        valid = false;
    }
    if (password === "") {
        setErrorMessage("loginPasswordError", "Password is required.");
        valid = false;
    }

    if (password.length !== 6) {
        setErrorMessage("loginPasswordError", "Password must be exactly 6 characters.");
        valid = false;
    }

    if (valid) {
        try {
            await loginUser(email, password);
            document.getElementById("loginForm").reset();
        } catch (error) {
            // Error is already handled in loginUser function
        }
    }
}

async function handleRegister(e) {
    e.preventDefault();

    let valid = true;
    const username = document.getElementById("registerUsername").value.trim();
    const email = document.getElementById("registerEmail").value.trim();
    const password = document.getElementById("registerPassword").value.trim();
    const confirmPassword = document.getElementById("registerConfirmPassword").value.trim();

    const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

    setErrorMessage("registerUsernameError", "");
    setErrorMessage("registerEmailError", "");
    setErrorMessage("registerPasswordError", "");
    setErrorMessage("registerConfirmPasswordError", "");

    if (username.length < 3) {
        setErrorMessage("registerUsernameError", "Username must be at least 3 characters.");
        valid = false;
    }

    if (!emailRegex.test(email)) {
        setErrorMessage("registerEmailError", "Enter a valid email address (e.g., name@domain.com).");
        valid = false;
    }

    if (password.length !== 6) {
        setErrorMessage("registerPasswordError", "Password must be exactly 6 characters.");
        valid = false;
    }

    if (password !== confirmPassword) {
        setErrorMessage("registerConfirmPasswordError", "Passwords do not match.");
        valid = false;
    }

    if (valid) {
        try {
            await registerUser({ username, email, password });
            document.getElementById("registerForm").reset();
            showPage("login");
        } catch (error) {
            // Error is already handled in registerUser function
        }
    }
}

async function handleEditProfile(e) {
    e.preventDefault();

    let valid = true;
    const newUsername = document.getElementById("editUsername").value.trim();
    const newEmail = document.getElementById("editEmail").value.trim();

    const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

    setErrorMessage("editUsernameError", "");
    setErrorMessage("editEmailError", "");

    if (newUsername.length < 3) {
        setErrorMessage("editUsernameError", "Username must be at least 3 characters.");
        valid = false;
    }

    if (!emailRegex.test(newEmail)) {
        setErrorMessage("editEmailError", "Enter a valid email address (e.g., name@domain.com).");
        valid = false;
    }

    if (valid) {
        try {
            await updateUserProfile({ username: newUsername, email: newEmail });
            showPage("profile");
        } catch (error) {
            // Error is already handled in updateUserProfile function
        }
    }
}

// ==================== PLACEHOLDER FUNCTIONS ====================
// These functions need to be implemented based on your backend API

function updateMemberDashboard() {
    // To be implemented based on backend API
    console.log("Update member dashboard");
}

function renderAdminMembers(members) {
    // To be implemented based on backend API
    console.log("Render admin members", members);
}

function renderAdminBooks(books) {
    // To be implemented based on backend API
    console.log("Render admin books", books);
}

function joinWaitingList(bookId) {
    // To be implemented based on backend API
    console.log("Join waiting list for book", bookId);
}

function editBook(bookId) {
    // To be implemented based on backend API
    console.log("Edit book", bookId);
}

function deleteBook(bookId) {
    // To be implemented based on backend API
    console.log("Delete book", bookId);
}

function downloadMostBorrowedCSV() {
    // To be implemented based on backend API
    console.log("Download most borrowed CSV");
}

function printReportsAsPDF() {
    // To be implemented based on backend API
    console.log("Print reports as PDF");
}