import * as React from "react";
import { useNavigate } from "react-router-dom";
import AppBar from "@mui/material/AppBar";
import Box from "@mui/material/Box";
import Toolbar from "@mui/material/Toolbar";
import IconButton from "@mui/material/IconButton";
import Typography from "@mui/material/Typography";
import Menu from "@mui/material/Menu";
import Container from "@mui/material/Container";
import Button from "@mui/material/Button";
import MenuItem from "@mui/material/MenuItem";
import Avatar from "@mui/material/Avatar";
import Brightness4Icon from "@mui/icons-material/Brightness4";
import Brightness7Icon from "@mui/icons-material/Brightness7";
import AccountCircle from "@mui/icons-material/AccountCircle";
import { useTheme } from "../ThemeContext";
import { useAuth } from "../contexts/AuthContext";
import { useFeedback } from "../contexts/FeedbackContext";
import { ColorConstants } from "./constants/ColorConstants";

export default function NavBar() {
  const { theme, toggleTheme } = useTheme();
  const { currentUser, signOut } = useAuth();
  const { openFeedback } = useFeedback();
  const navigate = useNavigate();
  const [anchorElUser, setAnchorElUser] = React.useState<null | HTMLElement>(null);

  const colors = ColorConstants[theme as "light" | "dark"];
  const navTextColor = "#ECECDF";
  const hoverBg = "rgba(255,255,255,0.08)";

  const handleLogout = async () => {
    try {
      await signOut();
      navigate("/login");
    } catch (error) {
      console.error("Failed to log out:", error);
    }
    setAnchorElUser(null);
  };

  return (
    <AppBar
      position="fixed"
      sx={{
        zIndex: (t) => t.zIndex.drawer + 1,
        backgroundColor: "#3A404C",
        boxShadow: "none",
        borderBottom: "3px solid transparent",
        borderImage: "linear-gradient(90deg, #FF3366 0%, #20A4F4 100%) 1",
      }}
    >
      <Container maxWidth="xl">
        <Toolbar disableGutters sx={{ gap: 1, justifyContent: "space-between" }}>
          {/* Brand logo + wordmark — always returns to the unified feed */}
          <Box
            onClick={() => navigate("/")}
            sx={{
              display: "flex",
              alignItems: "center",
              gap: 1,
              cursor: "pointer",
              userSelect: "none",
            }}
          >
            <Box
              component="img"
              src="/logo.png"
              alt="The Offensive Line"
              sx={{
                width: 36,
                height: 36,
                borderRadius: 1,
                objectFit: "contain",
              }}
            />
            <Typography
              variant="h6"
              noWrap
              sx={{
                color: navTextColor,
                fontWeight: 700,
                letterSpacing: 0.3,
              }}
            >
              The Offensive Line
            </Typography>
          </Box>

          {/* Theme toggle and user menu */}
          <Box sx={{ display: "flex", alignItems: "center" }}>
            <IconButton
              sx={{ ml: 1, color: navTextColor }}
              onClick={toggleTheme}
              aria-label="toggle theme"
            >
              {theme === "dark" ? <Brightness7Icon /> : <Brightness4Icon />}
            </IconButton>

            {currentUser ? (
              <div>
                <IconButton
                  size="large"
                  aria-label="account of current user"
                  aria-controls="menu-appbar"
                  aria-haspopup="true"
                  onClick={(e) => setAnchorElUser(e.currentTarget)}
                  color="inherit"
                >
                  {currentUser.photoURL ? (
                    <Avatar
                      src={currentUser.photoURL}
                      alt={currentUser.displayName || "account"}
                      sx={{ width: 32, height: 32 }}
                    />
                  ) : (
                    <AccountCircle />
                  )}
                </IconButton>
                <Menu
                  id="menu-appbar"
                  anchorEl={anchorElUser}
                  anchorOrigin={{ vertical: "top", horizontal: "right" }}
                  keepMounted
                  transformOrigin={{ vertical: "top", horizontal: "right" }}
                  open={Boolean(anchorElUser)}
                  onClose={() => setAnchorElUser(null)}
                  sx={{
                    "& .MuiPaper-root": {
                      backgroundColor: colors.componentBackground,
                    },
                    "& .MuiMenuItem-root": {
                      color: colors.text,
                      "&:hover": {
                        backgroundColor: hoverBg,
                      },
                    },
                  }}
                >
                  <MenuItem
                    onClick={() => {
                      navigate("/profile");
                      setAnchorElUser(null);
                    }}
                  >
                    <Typography textAlign="center">Profile</Typography>
                  </MenuItem>
                  <MenuItem
                    onClick={() => {
                      openFeedback();
                      setAnchorElUser(null);
                    }}
                  >
                    <Typography textAlign="center">Feedback</Typography>
                  </MenuItem>
                  <MenuItem onClick={handleLogout}>
                    <Typography textAlign="center">Logout</Typography>
                  </MenuItem>
                </Menu>
              </div>
            ) : (
              <Button color="inherit" onClick={() => navigate("/login")} sx={{ ml: 1 }}>
                Login
              </Button>
            )}
          </Box>
        </Toolbar>
      </Container>
    </AppBar>
  );
}
